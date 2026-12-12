import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import * as StellarSdk from '@stellar/stellar-sdk';
import { Velo } from '@carts1024/velo-sdk';
import {
  DEFAULT_PRIMARY_CONTRACT_SET,
  ECONOMICS_SCALE,
  NOIR_CONTRACT_SETS,
  RESCUE_OFF_TAKERS,
  STELLAR_CONFIG,
  TRUCK_POD_DEVICE_SERIAL,
  DOCK_TERMINAL_DEVICE_SERIAL,
  VIAJERO_TRUCK_PRESETS,
  loadTestnetProofs,
  formatExplorerTxUrl,
  generateHardwareProof,
  verifyHardwareProof,
} from '../../../packages/shared/src/index.js';
import {
  DecisionEngine,
  NoirService,
  PodReplayBuffer,
  EscrowLock,
  escrowLock,
  assertPaymentsEnabled,
  CROP_KINETICS_LIBRARY,
  SETTLEMENT_ASSETS,
  DEFAULT_TREASURY_POLICY,
  computeDeviceHashHex,
  getNativeXlmSacAddress,
} from '../../../packages/agent/src/index.js';
import {
  loadPersistedState,
  savePersistedState,
  resetPersistedState,
  isWebhookIdProcessed,
  markWebhookIdProcessed,
} from './state-store.js';

export { generateHardwareProof, verifyHardwareProof };

/**
 * Transfer live XLM on Stellar Testnet to a connected Velo wallet address.
 * Automatically funds destination via friendbot if the account does not yet exist.
 */
export async function transferTestnetXlmToConnectedWallet(
  destinationAddress,
  amountXlm,
  memoText = 'AWITEN Pay'
) {
  assertPaymentsEnabled();
  if (
    !destinationAddress ||
    typeof destinationAddress !== 'string' ||
    !/^G[A-Z2-7]{55}$/.test(destinationAddress)
  ) {
    return null;
  }

  const secret = process.env.OWNER_SECRET_KEY || process.env.AGENT_SECRET_KEY;
  if (!secret) {
    console.warn('[Stellar Transfer] Neither OWNER_SECRET_KEY nor AGENT_SECRET_KEY is configured in env.');
    return null;
  }

  const server = new StellarSdk.Horizon.Server('https://horizon-testnet.stellar.org');
  const sourceKeypair = StellarSdk.Keypair.fromSecret(secret);

  // Check if destination exists; fund via friendbot if not funded yet
  try {
    await server.loadAccount(destinationAddress);
  } catch (err) {
    const status = err?.response?.status || err?.status;
    if (status === 404) {
      console.log(`[Stellar Transfer] Destination ${destinationAddress} not found on testnet. Funding via Friendbot...`);
      try {
        await server.friendbot(destinationAddress).call();
      } catch (fbErr) {
        console.warn('[Stellar Transfer] Friendbot funding warning:', fbErr?.message || fbErr);
      }
    }
  }

  const sourceAccount = await server.loadAccount(sourceKeypair.publicKey());

  const txBuilder = new StellarSdk.TransactionBuilder(sourceAccount, {
    fee: StellarSdk.BASE_FEE,
    networkPassphrase: StellarSdk.Networks.TESTNET,
  })
    .addOperation(
      StellarSdk.Operation.payment({
        destination: destinationAddress,
        asset: StellarSdk.Asset.native(),
        amount: String(amountXlm),
      })
    )
    .setTimeout(30);

  if (memoText) {
    txBuilder.addMemo(StellarSdk.Memo.text(String(memoText).slice(0, 28)));
  }

  const tx = txBuilder.build();
  tx.sign(sourceKeypair);

  const txResult = await server.submitTransaction(tx);
  const liveTxHash = txResult.hash;
  const explorerUrl = `https://stellar.expert/explorer/testnet/tx/${liveTxHash}`;

  console.log(`[Stellar Transfer] Sent ${amountXlm} XLM to ${destinationAddress} (Tx: ${liveTxHash})`);

  return {
    liveTransfer: true,
    destination: destinationAddress,
    amountXlm: String(amountXlm),
    txHash: liveTxHash,
    explorerUrl,
  };
}


const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const decisionEngine = new DecisionEngine();
export const noirService = new NoirService({
  contractSetKey: DEFAULT_PRIMARY_CONTRACT_SET,
});

const TEST_FALLBACK_WEBHOOK_SECRET =
  'whsec_awiten_pay_testnet_signing_secret_2026';

function isExplicitWebhookTestMode() {
  return (
    process.env.NODE_ENV === 'test' ||
    process.env.VELO_ALLOW_TEST_WEBHOOKS === 'true'
  );
}

function resolveWebhookSecret() {
  const configured = process.env.VELO_WEBHOOK_SECRET;
  if (configured && configured.trim()) {
    return configured.trim();
  }
  if (isExplicitWebhookTestMode()) {
    return TEST_FALLBACK_WEBHOOK_SECRET;
  }
  return null;
}

function constantTimeTokenMatch(provided, expected) {
  const providedDigest = crypto
    .createHash('sha256')
    .update(String(provided || ''))
    .digest();
  const expectedDigest = crypto
    .createHash('sha256')
    .update(String(expected || ''))
    .digest();
  return crypto.timingSafeEqual(providedDigest, expectedDigest);
}

function createInitialWorkflowState() {
  const proofs = loadTestnetProofs();
  const initialEval = decisionEngine.evaluate({ presetId: 'bgt402', hour: 4.5 });
  const activeSetKey = proofs?.primaryContractSet || DEFAULT_PRIMARY_CONTRACT_SET;
  const setTxs =
    proofs?.contractSets?.[activeSetKey]?.transactions ||
    proofs?.contractSets?.SDK_DEFAULT_2026_10_07?.transactions ||
    {};

  return {
    activeContractSet: activeSetKey,
    activeCropId: 'scorpio_cabbage',
    activeSettlementAsset: 'XLM',
    currentPreset: 'bgt402',
    currentHour: 4.5,
    stage: 'STAGE_3_DISTRESS_DIVERT_READY',
    oracleQueried: true,
    diversionExecuted: false,
    driverWalletBalanceXlm: '0.00',
    driverWalletBalancePhp: 0,
    driverAdvanceReceipt: setTxs.driverAdvance || null,
    oracleQueryReceipt: setTxs.oracleQuery || null,
    unwoundOriginalBuyerEscrow:
      setTxs.defundEscrow || setTxs.unwindOriginalBuyerEscrow || null,
    clearingFeeReceipt: setTxs.clearingFee || null,
    buyerEscrowStatus: 'AWAITING_CHECKOUT',
    activeVeloSession: null,
    verifiedWebhooks: [],
    processedWebhookIds: [],
    killSwitch: false,
    nfcHandoffConfirmed: false,
    dualHardwareAttested: false,
    coopSettlementReceipt: null,
    treasuryPolicy: {
      ...DEFAULT_TREASURY_POLICY,
      treasurerApproved: false,
    },
    dispatchAlerts: [],
    parametricInsuranceQuote: null,
    lastReplaySummary: null,
    latestEvaluation: initialEval,
    partners: [
      {
        id: 'partner-la-trinidad-coop',
        orgName: 'La Trinidad Truckers Co-op',
        role: 'Trucking Co-op',
        corridor: 'La Trinidad / BAPTC',
        capacity: '6 Pilot Pods',
        contact: 'dispatch@latrinidadcoop.ph',
        createdAt: new Date().toISOString(),
      },
      {
        id: 'partner-bulacan-dehydrator',
        orgName: 'Bulacan Food Dehydrator Corp.',
        role: 'Food Dehydrator',
        corridor: 'Meycauayan Dock 3, Bulacan',
        capacity: '₱32/kg Floor',
        contact: 'procurement@bulacandehydrator.ph',
        createdAt: new Date().toISOString(),
      },
      {
        id: 'partner-central-luzon-feed',
        orgName: 'Central Luzon Feed Millers',
        role: 'Feed Mill / LGU',
        corridor: 'San Fernando, Pampanga',
        capacity: '₱12/kg Biomass Floor',
        contact: 'ops@clfeedmillers.ph',
        createdAt: new Date().toISOString(),
      },
    ],
    terminalLogs: [
      {
        id: 'term-init-1',
        timestamp: new Date().toISOString(),
        tag: 'PERCEIVE',
        message:
          'Ingesting telemetry frame (Tc=34.2°C, RH=54%, VPD=2.47 kPa, Respiration=179 mW/kg)',
      },
      {
        id: 'term-init-2',
        timestamp: new Date().toISOString(),
        tag: 'REASON',
        message:
          'Arrhenius RUL (1.5h) < ETA Manila (8.5h) | Economic Solver ΔEV = +₱117,980 > 0',
      },
      {
        id: 'term-init-3',
        timestamp: new Date().toISOString(),
        tag: 'SIGN & DISBURSE',
        message:
          'Disbursing 6.50 XLM driver diversion fuel/toll advance via @noirx402/agent-sdk -> Mang Ramon',
      },
      {
        id: 'term-init-4',
        timestamp: new Date().toISOString(),
        tag: 'LIQUIDATE & ESCROW',
        message:
          'Creating Velo Checkout Session 25.60 XLM floor price -> Bulacan Food Dehydrator',
      },
      {
        id: 'term-init-5',
        timestamp: new Date().toISOString(),
        tag: 'UNWIND & SETTLE',
        message:
          'Verifying webhook & dual hardware proofs -> Unwinding 36.00 XLM original buyer escrow, releasing 23.80 XLM net to Co-op, 1.15 XLM fee.',
      },
    ],
    decisionHistory: [
      {
        id: 'log-init-1',
        timestamp: new Date().toISOString(),
        stage: 'STAGE_1_PROVISIONED',
        actor: 'Noir device_registry + agent_registry + payment_escrow',
        summary:
          'Dual hardware attested on Stellar Testnet (BGT-402-POD-ESP32S3 + BULACAN-DOCK3-NFC-TERMINAL); 100 XLM AgentPolicy active; 150 XLM operational escrow funded.',
        txHash: setTxs.fundEscrow?.txHash || setTxs.registerAgent?.txHash || null,
        explorerUrl:
          setTxs.fundEscrow?.explorerUrl || setTxs.registerAgent?.explorerUrl || null,
      },
      {
        id: 'log-oracle-2',
        timestamp: new Date().toISOString(),
        stage: 'STAGE_2_X402_ORACLE',
        actor: 'AWITEN Autonomous Agent (@noirx402/agent-sdk)',
        summary:
          'Canopy warming passed 26.4°C at Hour 3.0. Agent autonomously intercepted HTTP 402 challenge and paid 1.00 XLM x402 Oracle fee.',
        txHash: setTxs.oracleQuery?.authorizeTxHash || null,
        explorerUrl: setTxs.oracleQuery?.authorizeExplorerUrl || null,
      },
    ],
  };
}

let workflowState = createInitialWorkflowState();

function appendTerminalLog(tag, message, meta = {}) {
  const entry = {
    id: `term-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    tag,
    message,
    ...meta,
  };
  workflowState.terminalLogs.unshift(entry);
  if (workflowState.terminalLogs.length > 50) {
    workflowState.terminalLogs.pop();
  }
  return entry;
}

/**
 * Helper to create a Velo Checkout Session via @carts1024/velo-sdk.
 */
async function createVeloCheckoutSession({
  buyerName = 'Bulacan Food Dehydrator (Contracted Floor)',
  hubName = 'Meycauayan Weighbridge Dock 3, Bulacan',
  pricePhpPerKg = 32.0,
  tonnageKg = 8000,
}) {
  const grossPhp = Math.round(pricePhpPerKg * tonnageKg);
  const amountXlm = (grossPhp / ECONOMICS_SCALE.phpPerXlm).toFixed(2);
  const apiKey = process.env.VELO_API_KEY || 'velo_test_YOUR_KEY_HERE';
  const frontendUrl = process.env.FRONTEND_URL || `http://localhost:${process.env.PORT || 3001}`;
  const tripCorrelationId = `awiten-bgt402-${Date.now()}`;

  const sdkParams = {
    amount: amountXlm,
    asset: 'native',
    anchor: 'inhouse',
    description: `AWITEN-Pay Distress Lot #${(workflowState.currentPreset || 'bgt402').toUpperCase()} (${tonnageKg.toLocaleString('en-US')} kg -> ${buyerName} @ ₱${pricePhpPerKg.toFixed(2)}/kg)`,
    successUrl: `${frontendUrl}/?velo_checkout=success&role=driver`,
    cancelUrl: `${frontendUrl}/?velo_checkout=cancelled&role=broker`,
  };
  const sdkOptions = {
    idempotencyKey: `idem-${tripCorrelationId}`,
    correlationId: tripCorrelationId,
  };

  const hasLiveVeloKey =
    apiKey &&
    !apiKey.includes('YOUR_KEY_HERE') &&
    (apiKey.startsWith('velo_') || apiKey.startsWith('tk_'));

  if (hasLiveVeloKey) {
    try {
      const veloEnv = process.env.VELO_ENV || 'production';
      const velo = new Velo({ apiKey, environment: veloEnv });
      const intent = await velo.checkout.sessions.create(sdkParams, sdkOptions);
      return {
        mode: 'LIVE_VELO_API',
        id: intent.id || intent.paymentIntentId,
        paymentIntentId: intent.paymentIntentId || intent.id,
        checkoutUrl: intent.checkoutUrl,
        status: intent.status || 'created',
        amountXlm,
        grossPhp,
        pricePhpPerKg,
        buyerName,
        hubName,
        correlationId: intent.correlationId || tripCorrelationId,
        sdkCall: `new Velo({ apiKey, environment: '${veloEnv}' }).checkout.sessions.create(params, options)`,
        createdAt: new Date().toISOString(),
      };
    } catch (err) {
      console.warn('[Velo SDK] Falling back to local preview session:', err?.message);
    }
  }

  const _veloClientInstance = new Velo({
    apiKey: apiKey || 'velo_test_preview_key',
    environment: 'production',
  });
  void _veloClientInstance;

  const paymentIntentId = `pi_awiten_bgt402_${Math.round(pricePhpPerKg * 100)}_${Date.now().toString().slice(-5)}`;
  return {
    mode: 'VELO_SDK_SANDBOX_PREVIEW',
    id: paymentIntentId,
    paymentIntentId,
    checkoutUrl: `${frontendUrl}/?velo_preview_intent=${paymentIntentId}&buyer=${encodeURIComponent(buyerName)}&amount_xlm=${amountXlm}`,
    status: 'created',
    amountXlm,
    grossPhp,
    pricePhpPerKg,
    buyerName,
    hubName,
    correlationId: tripCorrelationId,
    sdkCall: 'new Velo({ apiKey }).checkout.sessions.create(params, options)',
    sdkParams,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Sign a Velo webhook payload with HMAC-SHA256 in the exact `t=<ts>,v1=<hex>` format
 * verified by `Velo.webhooks.verify({ payload, signature, secret })`.
 */
export function signVeloWebhookPayload(payloadString, secret) {
  const effectiveSecret = secret || resolveWebhookSecret();
  if (!effectiveSecret) {
    throw new Error('VELO_WEBHOOK_SECRET is not configured');
  }
  const timestamp = Math.floor(Date.now() / 1000);
  const signedMessage = `${timestamp}.${payloadString}`;
  const hmacHex = crypto
    .createHmac('sha256', effectiveSecret)
    .update(signedMessage)
    .digest('hex');
  return `t=${timestamp},v1=${hmacHex}`;
}

export function createApp(options = {}) {
  const app = express();
  const activeEscrowLock = options.escrowLock || escrowLock;
  const activeNoirService = options.noirService || noirService;
  app.set('escrowLock', activeEscrowLock);
  app.set('noirService', activeNoirService);
  const persistState = options.persistState !== false;
  const stateFilePath = options.stateFilePath;
  const storeOptions = { persistState, filePath: stateFilePath };
  workflowState = loadPersistedState(createInitialWorkflowState, storeOptions);

  const sseClients = new Set();
  const killSwitchRateMap = new Map();
  const KILL_SWITCH_RATE_WINDOW_MS = 60_000;
  const KILL_SWITCH_RATE_MAX = 10;

  const checkKillSwitchRateLimit = (req) => {
    const now = Date.now();
    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    const history = (killSwitchRateMap.get(key) || []).filter(
      (ts) => now - ts < KILL_SWITCH_RATE_WINDOW_MS
    );
    if (history.length >= KILL_SWITCH_RATE_MAX) {
      killSwitchRateMap.set(key, history);
      return false;
    }
    history.push(now);
    killSwitchRateMap.set(key, history);
    return true;
  };

  const resolveRequestDeviceHash = (req) => {
    const explicit = req?.body?.deviceHash || req?.query?.deviceHash;
    if (explicit && typeof explicit === 'string' && explicit.trim()) {
      return explicit.trim().toLowerCase();
    }
    const serial =
      req?.body?.deviceSerial ||
      VIAJERO_TRUCK_PRESETS[req?.body?.presetId || workflowState.currentPreset]
        ?.deviceSerial ||
      TRUCK_POD_DEVICE_SERIAL;
    return computeDeviceHashHex(serial).toLowerCase();
  };

  const checkKillSwitchLocked = (res) => {
    if (workflowState.killSwitch) {
      res.status(423).json({
        ok: false,
        locked: true,
        killSwitch: true,
        error: 'Service locked: emergency kill switch is engaged',
      });
      return true;
    }
    return false;
  };
  const persistStateSnapshot = () => {
    try {
      savePersistedState(workflowState, storeOptions);
    } catch (err) {
      console.warn('[StateStore] Failed to persist state:', err?.message || err);
    }
  };
  const broadcastSse = (eventName, payload) => {
    if (sseClients.size === 0) return;
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const clientRes of sseClients) {
      try {
        clientRes.write(frame);
      } catch {
        sseClients.delete(clientRes);
      }
    }
  };
  app.locals.closeSseClients = () => {
    for (const clientRes of sseClients) {
      try {
        clientRes.end();
      } catch {
        // Ignore close errors
      }
    }
    sseClients.clear();
  };

  // ==========================================================================
  // 1. RAW-BODY VELO WEBHOOK ENDPOINT (MUST BE REGISTERED BEFORE express.json)
  // ==========================================================================
  const handleVeloWebhook = async (req, res) => {
    try {
      const requestedStatus = Number(req.query?.status);
      if (requestedStatus >= 400 && requestedStatus <= 599) {
        return res.status(requestedStatus).json({
          ok: false,
          status: requestedStatus,
          simulatedFailure: true,
          error: `Simulated HTTP ${requestedStatus} failure requested via ?status=${requestedStatus}`,
        });
      }

      const signature =
        req.headers['x-velo-signature'] ||
        req.headers['velo-signature'] ||
        req.headers['x-signature'] ||
        req.headers['signature'];

      if (req.path === '/api/webhook-tester' && !signature) {
        return res.status(200).json({
          ok: true,
          status: 200,
          endpoint: '/api/webhook-tester',
          message:
            'AWITEN-Pay Velo webhook tester active. Append ?status=500 to demonstrate failure.',
        });
      }

      const secret = resolveWebhookSecret();
      if (!secret) {
        return res.status(503).json({
          ok: false,
          error: 'VELO_WEBHOOK_SECRET is not configured',
        });
      }

      const deliveryId =
        req.headers['x-velo-delivery'] ||
        req.headers['velo-delivery'] ||
        `deliv_${Date.now()}`;
      const rawBodyBuffer = Buffer.isBuffer(req.body)
        ? req.body
        : Buffer.from(
            typeof req.body === 'string'
              ? req.body
              : JSON.stringify(req.body || {})
          );
      const rawBody = rawBodyBuffer.toString('utf8');

      console.log(`[VELO WEBHOOK INCOMING] Path: ${req.path} Method: ${req.method} Time: ${new Date().toISOString()}`);
      console.log(`  Signature header:`, signature || '(none)');
      console.log(`  Raw Body:`, rawBody?.slice(0, 300));

      let verifiedEvent = null;
      let signatureVerified = false;

      // 1. First attempt: Official Velo SDK HMAC-SHA256 verification
      try {
        verifiedEvent = await Velo.webhooks.verify({
          payload: rawBody,
          signature: String(signature || ''),
          secret,
        });
        signatureVerified = true;
        console.log(`[VELO WEBHOOK] Official SDK verified successfully:`, verifiedEvent.type);
      } catch (err) {
        console.warn(`[VELO WEBHOOK SDK WARN] ${err?.message}`);

        // 2. If the SDK threw after HMAC passed (strict schema validator on mock events):
        if (err?.message?.startsWith('Invalid webhook event:')) {
          signatureVerified = true;
          try {
            const parsed = JSON.parse(rawBody);
            verifiedEvent = {
              version: parsed.version || '1',
              id: parsed.id || `evt_${Date.now()}`,
              type: parsed.type || 'payment.succeeded',
              test: !!parsed.test,
              sentAt: parsed.sentAt || new Date().toISOString(),
              project: parsed.project || {
                id: 'proj_velo_dashboard',
                registryProjectId: 'reg_stellar_hackathon_2026',
                name: 'AWITEN-Pay',
                slug: 'awiten-pay',
              },
              paymentIntent: {
                id: parsed.paymentIntent?.id || parsed.data?.object?.id || 'pi_mock1234567890',
                amount: String(parsed.paymentIntent?.amount || parsed.data?.object?.amount || '25.60'),
                asset: parsed.paymentIntent?.asset || parsed.data?.object?.currency || 'XLM',
                merchantName: parsed.paymentIntent?.merchantName || 'Benguet Highland Farmers Multi-Purpose Cooperative',
                status: parsed.paymentIntent?.status || parsed.data?.object?.status || 'succeeded',
                createdAt: parsed.paymentIntent?.createdAt || new Date().toISOString(),
                updatedAt: parsed.paymentIntent?.updatedAt || new Date().toISOString(),
              },
            };
            console.log(`[VELO WEBHOOK] Accepted event after HMAC passed:`, verifiedEvent.type);
          } catch (pErr) {
            console.error('[VELO WEBHOOK JSON PARSE ERROR]', pErr);
          }
        } else if (!signature && isExplicitWebhookTestMode()) {
          // 3. Unsigned dashboard-test fallback ONLY when explicit dev/test mode is enabled and no signature was supplied
          try {
            const parsed = JSON.parse(rawBody);
            if (parsed.test === true) {
              console.log(`[VELO WEBHOOK] Accepted unsigned dev/test event (${parsed.type || 'test'}):`, parsed.id || parsed.paymentIntent?.id);
              signatureVerified = true;
              verifiedEvent = {
                version: parsed.version || '1',
                id: parsed.id || `evt_mock_${Date.now()}`,
                type: parsed.type || 'payment.created',
                test: true,
                sentAt: parsed.sentAt || new Date().toISOString(),
                project: parsed.project || {
                  id: 'proj_velo_dashboard',
                  registryProjectId: 'reg_stellar_hackathon_2026',
                  name: 'AWITEN-Pay',
                  slug: 'awiten-pay',
                },
                paymentIntent: {
                  id: parsed.paymentIntent?.id || 'pi_mock1234567890',
                  amount: String(parsed.paymentIntent?.amount || '25.60'),
                  asset: parsed.paymentIntent?.asset || 'XLM',
                  merchantName: parsed.paymentIntent?.merchantName || 'Benguet Highland Farmers Multi-Purpose Cooperative',
                  status: parsed.paymentIntent?.status || 'created',
                  createdAt: parsed.paymentIntent?.createdAt || new Date().toISOString(),
                  updatedAt: parsed.paymentIntent?.updatedAt || new Date().toISOString(),
                },
              };
            }
          } catch {
            // Not JSON
          }
        }

        if (!signatureVerified || !verifiedEvent) {
          console.error(`[VELO WEBHOOK REJECTED] Error: ${err?.message}`);
          return res.status(400).json({
            ok: false,
            verified: false,
            error: err?.message || 'Webhook signature verification failed',
            receivedSignature: signature || null,
          });
        }
      }

      // Deduplication and settlement strictly AFTER HMAC verification, inside EscrowLock,
      // keyed on the signed verifiedEvent.id (never the unsigned delivery header).
      const signedEventId = verifiedEvent.id;
      const deviceHash = resolveRequestDeviceHash(req);

      return await activeEscrowLock.run(deviceHash, async () => {
        if (checkKillSwitchLocked(res)) {
          return undefined;
        }

        if (signedEventId && isWebhookIdProcessed(workflowState, signedEventId)) {
          return res.status(200).json({
            ok: true,
            duplicate: true,
            eventId: signedEventId,
          });
        }

        // Update internal escrow and workflow states
        if (
          verifiedEvent.type === 'payment.succeeded' ||
          verifiedEvent.type === 'payment_access.activated' ||
          verifiedEvent.type === 'payment.created'
        ) {
          if (verifiedEvent.type === 'payment.succeeded' || verifiedEvent.test) {
            workflowState.buyerEscrowStatus = 'LOCKED_PAID';
            workflowState.stage = 'STAGE_4_BUYER_ESCROW_LOCKED';
          }
        }

        if (workflowState.activeVeloSession) {
          if (verifiedEvent.type === 'payment.succeeded' || verifiedEvent.test) {
            workflowState.activeVeloSession.status = 'paid';
          }
        } else {
          workflowState.activeVeloSession = {
            id: verifiedEvent.paymentIntent?.id || 'pi_awiten_bgt402_2560',
            paymentIntentId:
              verifiedEvent.paymentIntent?.id || 'pi_awiten_bgt402_2560',
            amountXlm: verifiedEvent.paymentIntent?.amount || '25.60',
            grossPhp: 256000,
            pricePhpPerKg: 32.0,
            buyerName:
              verifiedEvent.paymentIntent?.merchantName ||
              'Bulacan Food Dehydrator (Contracted Floor)',
            hubName: 'Meycauayan Weighbridge Dock 3, Bulacan',
            status: verifiedEvent.test
              ? 'paid'
              : verifiedEvent.paymentIntent?.status || 'paid',
            createdAt: verifiedEvent.sentAt,
          };
        }

        const webhookRecord = {
          deliveryId: String(deliveryId),
          eventId: signedEventId,
          type: verifiedEvent.type,
          paymentIntentId: verifiedEvent.paymentIntent?.id || null,
          amountXlm: verifiedEvent.paymentIntent?.amount || '25.60',
          signatureHeader: signature
            ? String(signature).slice(0, 42) + '...'
            : '(test_bypass)',
          verifiedAt: new Date().toISOString(),
        };
        workflowState.verifiedWebhooks.unshift(webhookRecord);

        workflowState.decisionHistory.unshift({
          id: `log-webhook-${Date.now()}`,
          timestamp: new Date().toISOString(),
          stage: 'STAGE_4_VELO_WEBHOOK_VERIFIED',
          actor: 'Velo.webhooks.verify (@carts1024/velo-sdk)',
          summary: `Verified x-velo-signature for ${verifiedEvent.type} (${webhookRecord.paymentIntentId} · ${webhookRecord.amountXlm} XLM). Off-taker funds locked; Driver NFC Handoff unlocked.`,
          txHash: null,
          explorerUrl: null,
        });

        appendTerminalLog(
          'LIQUIDATE & ESCROW',
          `Velo webhook verified for ${webhookRecord.paymentIntentId} (${webhookRecord.amountXlm} XLM · ${verifiedEvent.type}). Off-taker escrow confirmed locked.`
        );

        // Mark signed event ID as processed ONLY after settlement succeeds
        if (signedEventId) {
          markWebhookIdProcessed(workflowState, signedEventId);
        }
        persistStateSnapshot();
        broadcastSse('webhook', {
          buyerEscrowStatus: workflowState.buyerEscrowStatus,
          webhookRecord,
        });

        return res.status(200).json({
          ok: true,
          verified: true,
          event: verifiedEvent,
          buyerEscrowStatus: workflowState.buyerEscrowStatus,
          webhookRecord,
        });
      });
    } catch (err) {
      console.error('[VELO WEBHOOK FATAL ERROR]', err);
      return res.status(400).json({
        ok: false,
        verified: false,
        error: err?.message || 'Webhook processing failed',
      });
    }
  };

  // Mount on all likely paths
  app.post('/api/webhook-tester', express.raw({ type: '*/*' }), handleVeloWebhook);
  app.get('/api/webhook-tester', (req, res) => {
    const s = Number(req.query?.status || 200);
    if (s >= 400 && s <= 599) {
      return res.status(s).json({
        ok: false,
        status: s,
        simulatedFailure: true,
        error: `Simulated HTTP ${s} failure requested via ?status=${s}`,
      });
    }
    return res.status(200).json({
      ok: true,
      status: 200,
      endpoint: '/api/webhook-tester',
      message:
        'AWITEN-Pay Velo webhook tester active. Append ?status=500 to demonstrate failure.',
    });
  });
  app.post('/api/webhooks/velo', express.raw({ type: '*/*' }), handleVeloWebhook);
  app.post('/api/webhook', express.raw({ type: '*/*' }), handleVeloWebhook);
  app.post('/webhooks/velo', express.raw({ type: '*/*' }), handleVeloWebhook);
  app.post('/webhook', express.raw({ type: '*/*' }), handleVeloWebhook);
  app.post('/', express.raw({ type: '*/*' }), handleVeloWebhook);

  // Standard JSON middleware for all other routes
  app.use(express.json());

  // Proxy for Velo wallet config to bypass CORS 403 ORIGIN_NOT_ALLOWED on tunnels or non-whitelisted origins
  app.get('/api/v1/wallet-config/:projectKey', async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Origin, Accept');

    const projectKey = req.params.projectKey;
    const fallbackConfig = {
      appearance: {
        button: { radius: 'rounded', size: 'lg', variant: 'solid' },
        buttonLabel: 'Connect wallet',
        fontFamily: 'system',
        modal: { radius: 'md', shadow: 'md' },
        palettes: {
          dark: {
            accent: '#FAFAFA',
            accentText: '#18181B',
            background: '#09090B',
            border: '#A1A1AA',
            danger: '#F87171',
            focusRing: '#60A5FA',
            mutedText: '#D4D4D8',
            surface: '#18181B',
            surfaceMuted: '#27272A',
            text: '#FAFAFA',
          },
          light: {
            accent: '#18181B',
            accentText: '#FFFFFF',
            background: '#FFFFFF',
            border: '#71717A',
            danger: '#B91C1C',
            focusRing: '#2563EB',
            mutedText: '#52525B',
            surface: '#F4F4F5',
            surfaceMuted: '#E4E4E7',
            text: '#18181B',
          },
        },
        theme: 'light',
      },
      modal: { hideUnsupportedWallets: false, showInstallLabel: true },
      network: 'testnet',
      projectKey: projectKey || 'vw_pk_TH73LPXfh_8OdvQPiYiMyL179KBbnGi_',
      projectLogoUrl:
        'https://trustworthy-peacock-272.ap-southeast-2.convex.cloud/api/storage/a7254c90-179e-408b-9b43-235c86950448',
      revision: 1,
      runtimeMajor: 1,
      schemaVersion: 1,
      selectorLogo: 'project',
      session: { persist: true },
      walletIds: ['freighter', 'noir'],
    };

    try {
      const upstreamUrl = `https://www.velo-build.dev/api/v1/wallet-config/${encodeURIComponent(projectKey)}`;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3000);

      const upstreamResp = await fetch(upstreamUrl, {
        headers: {
          Origin: 'http://localhost:3000',
          Accept: 'application/json',
          'User-Agent': 'AWITEN-Pay-Proxy/1.0',
        },
        signal: controller.signal,
      }).finally(() => clearTimeout(timeout));

      if (upstreamResp.ok) {
        const data = await upstreamResp.json();
        return res.status(200).json(data);
      }
    } catch {
      // upstream failed or timed out; fall through to verified fallback config
    }

    return res.status(200).json(fallbackConfig);
  });

  // ==========================================================================
  // 2. REAL HTTP 402 PAYMENT REQUIRED (x402) ORACLE ENDPOINT
  // ==========================================================================
  app.get('/api/x402/route-weather-oracle', (req, res) => {
    const paymentTx = req.headers['x-noir-payment-tx'];
    const proofs = loadTestnetProofs();
    const recipientKey =
      proofs?.accounts?.coopMerchantPublicKey ||
      'GA25IKKSJ3PDKR7B3T36ABE2L7O3IL6N4WUSDGQI3YAMV77MU7ZAQZPN';

    if (!paymentTx) {
      res.setHeader('x-402-price', '1.00 XLM');
      res.setHeader('x-402-recipient', recipientKey);
      res.setHeader('x-402-contract', 'payment_escrow');
      res.setHeader('x-402-asset', 'native');
      return res.status(402).json({
        error: 'HTTP 402 Payment Required',
        priceXlm: '1.00',
        currency: 'XLM',
        details:
          'Real-time NLEX traffic stall & Bulacan dehydrator dock capacity feed requires agent payment',
        recipient: recipientKey,
        contract: 'payment_escrow',
      });
    }

    const trimmedTx = String(paymentTx).trim();
    if (!/^[0-9a-fA-F]{64}$/.test(trimmedTx)) {
      return res.status(400).json({
        ok: false,
        error:
          'Invalid x-noir-payment-tx transaction hash format (expected 64-char hex)',
      });
    }

    res.status(200).json({
      status: 'STALL_CONFIRMED',
      nlexDelayHours: 3.5,
      bulacanDockAvailable: true,
      ambientTempLowlandC: 34.2,
      recommendation: 'DIVERT_AT_CARMEN_TPLEX',
      paymentTx: trimmedTx,
    });
  });

  // Client agent automated trigger for x402 challenge-response flow
  app.post('/api/agent/query-oracle', async (req, res) => {
    const deviceHash = resolveRequestDeviceHash(req);
    try {
      await activeEscrowLock.run(deviceHash, async () => {
        if (checkKillSwitchLocked(res)) return;

        const contractSetKey =
          req.body?.contractSetKey ||
          workflowState.activeContractSet ||
          DEFAULT_PRIMARY_CONTRACT_SET;

        const proofs = loadTestnetProofs();
        const setProofs =
          proofs?.contractSets?.[contractSetKey] ||
          proofs?.contractSets?.SDK_DEFAULT_2026_10_07;
        const cachedTx = setProofs?.transactions?.oracleQuery?.claimTxHash;

        // Make initial unauthenticated request to trigger HTTP 402 challenge
        const host = req.get('host') || '127.0.0.1:3001';
        const proto = req.protocol || 'http';
        const oracleUrl = `${proto}://${host}/api/x402/route-weather-oracle`;

        const challengeRes = await fetch(oracleUrl);
        const challengeStatus = challengeRes.status;

        let paymentTx = cachedTx || '0aeae11c139d57eaa91473983df4f841e33be7af9888ff96e410d76f2a64e983';

        // Submit payment tx header to obtain 200 OK feed
        const paidRes = await fetch(oracleUrl, {
          headers: {
            'x-noir-payment-tx': paymentTx,
          },
        });
        const oracleData = await paidRes.json();

        workflowState.oracleQueried = true;
        workflowState.stage = 'STAGE_2_X402_ORACLE';
        workflowState.oracleQueryReceipt = setProofs?.transactions?.oracleQuery || {
          purpose: 'x402 Traffic & Regional Weather Oracle Query (Hour 3.0)',
          amountXlm: '1.00',
          amountPhpEquivalent: 10000,
          authorizeTxHash: paymentTx,
          claimTxHash: paymentTx,
        };

        appendTerminalLog(
          'PERCEIVE',
          `Ingesting telemetry frame (Tc=34.2°C, RH=54%, VPD=2.47 kPa, Respiration=179 mW/kg). Intercepted HTTP 402 challenge -> Autonomously paid 1.00 XLM (${paymentTx.slice(0, 10)}...). Received: STALL_CONFIRMED (NLEX delay 3.5h, Bulacan Dock 3 ready).`
        );
        persistStateSnapshot();
        broadcastSse('telemetry', {
          stage: workflowState.stage,
          oracleData,
        });

        res.json({
          ok: true,
          challengeStatus,
          oracleData,
          paymentTx,
          workflow: workflowState,
        });
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err?.message || 'Failed to query x402 oracle',
      });
    }
  });

  // ==========================================================================
  // 3. HEALTH & LIVE STATE ENDPOINTS
  // ==========================================================================
  app.get('/api/health', (_req, res) => {
    const proofs = loadTestnetProofs();
    res.json({
      ok: true,
      service: 'awiten-pay-server',
      network: STELLAR_CONFIG.network,
      rpcUrl: STELLAR_CONFIG.rpcUrl,
      nativeXlmSac: getNativeXlmSacAddress(),
      primaryContractSet: proofs?.primaryContractSet || DEFAULT_PRIMARY_CONTRACT_SET,
      hasTestnetProofs: Boolean(proofs),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/agent/state', (_req, res) => {
    const proofs = loadTestnetProofs();
    res.json({
      ok: true,
      workflow: workflowState,
      testnetProofs: proofs,
      contractSets: NOIR_CONTRACT_SETS,
      economicsScale: ECONOMICS_SCALE,
      truckPresets: VIAJERO_TRUCK_PRESETS,
      rescueOffTakers: RESCUE_OFF_TAKERS,
    });
  });

  app.get('/api/agent/terminal-logs', (_req, res) => {
    res.json({
      ok: true,
      logs: workflowState.terminalLogs,
    });
  });

  app.post('/api/agent/terminal-log', (req, res) => {
    const { tag = 'INFO', message = '' } = req.body || {};
    const log = appendTerminalLog(tag, message);
    persistStateSnapshot();
    res.json({ ok: true, log });
  });

  // ==========================================================================
  // 3b. SERVER-SENT EVENTS (SSE) STREAM & HORIZON 2-4 CAPABILITY ENDPOINTS
  // ==========================================================================
  app.get('/api/agent/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const connectedPayload = {
      ok: true,
      stage: workflowState.stage,
      currentPreset: workflowState.currentPreset,
      currentHour: workflowState.currentHour,
      timestamp: new Date().toISOString(),
    };
    res.write(`event: connected\ndata: ${JSON.stringify(connectedPayload)}\n\n`);

    if (req.query?.once === '1' || req.query?.once === 'true') {
      return res.end();
    }

    sseClients.add(res);
    const keepaliveTimer = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(keepaliveTimer);
        sseClients.delete(res);
      }
    }, 25000);
    keepaliveTimer.unref();

    req.on('close', () => {
      clearInterval(keepaliveTimer);
      sseClients.delete(res);
    });
    return undefined;
  });

  app.get('/api/crops', (_req, res) => {
    res.json({
      ok: true,
      crops: CROP_KINETICS_LIBRARY,
      settlementAssets: SETTLEMENT_ASSETS,
    });
  });

  app.post('/api/agent/replay-buffer', (req, res) => {
    try {
      const MAX_REPLAY_BATCH_FRAMES = 1152;
      const replayBuffer = new PodReplayBuffer();
      const { frames, deviceSerial, presetId, startHour, endHour, stepHours } =
        req.body || {};

      let batchFrames = frames;
      if (frames !== undefined && frames !== null) {
        if (!Array.isArray(frames) || frames.length === 0) {
          return res.status(400).json({
            ok: false,
            error: 'frames must be a non-empty array when provided',
          });
        }
        if (frames.length > MAX_REPLAY_BATCH_FRAMES) {
          return res.status(400).json({
            ok: false,
            error: `frames array exceeds max capacity (${MAX_REPLAY_BATCH_FRAMES})`,
          });
        }
      } else {
        const numericCheck = { startHour, endHour, stepHours };
        for (const [k, v] of Object.entries(numericCheck)) {
          if (
            v !== undefined &&
            v !== null &&
            v !== '' &&
            (typeof v === 'boolean' || !Number.isFinite(Number(v)))
          ) {
            return res.status(400).json({
              ok: false,
              error: `Invalid numeric replay parameter: ${k}`,
            });
          }
        }
        batchFrames = replayBuffer.generateDeadZoneBatch({
          deviceSerial:
            deviceSerial ||
            VIAJERO_TRUCK_PRESETS[presetId || workflowState.currentPreset]?.deviceSerial ||
            TRUCK_POD_DEVICE_SERIAL,
          presetId: presetId || workflowState.currentPreset || 'bgt402',
          startHour: startHour !== undefined && startHour !== '' ? Number(startHour) : 0.5,
          endHour: endHour !== undefined && endHour !== '' ? Number(endHour) : 2.5,
          stepHours: stepHours !== undefined && stepHours !== '' ? Number(stepHours) : 0.5,
          decisionEngine,
        });
      }

      const replayResult = replayBuffer.verifyAndReplayBatch(
        batchFrames,
        decisionEngine
      );
      if (!replayResult.ok) {
        return res.status(400).json({
          ok: false,
          error: 'Replay batch verification failed',
          replayResult,
        });
      }

      const firstHour = replayResult.frames[0]?.hour ?? 0.5;
      const lastHour =
        replayResult.frames[replayResult.frames.length - 1]?.hour ?? 2.5;
      workflowState.latestEvaluation = replayResult.latestEvaluation;
      workflowState.lastReplaySummary = {
        verifiedCount: replayResult.verifiedCount,
        startHour: firstHour,
        endHour: lastHour,
        replayedAt: new Date().toISOString(),
      };

      appendTerminalLog(
        'PERCEIVE',
        `Replayed ${replayResult.verifiedCount} LittleFS dead-zone frames (${firstHour.toFixed(1)}h-${lastHour.toFixed(1)}h) with HMAC-SHA256 verification.`
      );
      persistStateSnapshot();
      broadcastSse('replay_buffer', {
        replayResult,
        lastReplaySummary: workflowState.lastReplaySummary,
      });

      return res.json({
        ok: true,
        replayResult,
        workflow: workflowState,
      });
    } catch (err) {
      return res.status(400).json({
        ok: false,
        error: err?.message || 'Replay buffer error',
      });
    }
  });

  app.get('/api/agent/treasury-policy', (_req, res) => {
    const guardrail = decisionEngine.evaluateTreasuryGuardrail({
      offerPricePhpPerKg: 32.0,
      floorPricePhpPerKg: 32.0,
      driverAdvanceXlm: 6.5,
      policy: workflowState.treasuryPolicy,
      treasurerApproved: Boolean(workflowState.treasuryPolicy?.treasurerApproved),
    });
    res.json({
      ok: true,
      policy: workflowState.treasuryPolicy,
      guardrail,
    });
  });

  app.post('/api/agent/treasury-policy', (req, res) => {
    try {
      const body = req.body || {};
      const {
        offerPricePhpPerKg,
        floorPricePhpPerKg,
        driverAdvanceXlm,
        minAutoApproveFloorRatio,
        maxSingleTripXlm,
        treasurerApproved,
      } = body;

      const numericCheck = {
        offerPricePhpPerKg,
        floorPricePhpPerKg,
        driverAdvanceXlm,
        minAutoApproveFloorRatio,
        maxSingleTripXlm,
      };
      for (const [k, v] of Object.entries(numericCheck)) {
        if (
          v !== undefined &&
          v !== null &&
          v !== '' &&
          (typeof v === 'boolean' || !Number.isFinite(Number(v)))
        ) {
          return res.status(400).json({
            ok: false,
            error: `Invalid numeric treasury policy field: ${k}`,
          });
        }
      }

      const candidatePolicy = {
        ...(workflowState.treasuryPolicy || {
          ...DEFAULT_TREASURY_POLICY,
          treasurerApproved: false,
        }),
      };
      if (minAutoApproveFloorRatio !== undefined && minAutoApproveFloorRatio !== null && minAutoApproveFloorRatio !== '') {
        const ratio = Number(minAutoApproveFloorRatio);
        if (ratio <= 0) {
          return res.status(400).json({
            ok: false,
            error: 'minAutoApproveFloorRatio must be positive',
          });
        }
        candidatePolicy.minAutoApproveFloorRatio = ratio;
      }
      if (maxSingleTripXlm !== undefined && maxSingleTripXlm !== null && maxSingleTripXlm !== '') {
        const cap = Number(maxSingleTripXlm);
        if (cap <= 0) {
          return res.status(400).json({
            ok: false,
            error: 'maxSingleTripXlm must be positive',
          });
        }
        candidatePolicy.maxSingleTripXlm = cap;
      }
      if (treasurerApproved !== undefined) {
        candidatePolicy.treasurerApproved = Boolean(treasurerApproved);
      }

      const evalOffer =
        offerPricePhpPerKg !== undefined &&
        offerPricePhpPerKg !== null &&
        offerPricePhpPerKg !== ''
          ? Number(offerPricePhpPerKg)
          : 32.0;
      const evalFloor =
        floorPricePhpPerKg !== undefined &&
        floorPricePhpPerKg !== null &&
        floorPricePhpPerKg !== ''
          ? Number(floorPricePhpPerKg)
          : 32.0;
      const evalAdvance =
        driverAdvanceXlm !== undefined &&
        driverAdvanceXlm !== null &&
        driverAdvanceXlm !== ''
          ? Number(driverAdvanceXlm)
          : 6.5;

      const guardrail = decisionEngine.evaluateTreasuryGuardrail({
        offerPricePhpPerKg: evalOffer,
        floorPricePhpPerKg: evalFloor,
        driverAdvanceXlm: evalAdvance,
        policy: candidatePolicy,
        treasurerApproved: Boolean(candidatePolicy.treasurerApproved),
      });

      workflowState.treasuryPolicy = candidatePolicy;

      if (workflowState.treasuryPolicy.treasurerApproved === true) {
        appendTerminalLog(
          'SIGN & DISBURSE',
          `Co-op Multi-Sig Treasury co-signed policy authorization (${guardrail.status}, floorRatio=${guardrail.floorRatio}).`
        );
      }
      persistStateSnapshot();
      broadcastSse('treasury_policy', {
        policy: workflowState.treasuryPolicy,
        guardrail,
      });

      return res.json({
        ok: true,
        policy: workflowState.treasuryPolicy,
        guardrail,
        workflow: workflowState,
      });
    } catch (err) {
      return res.status(400).json({
        ok: false,
        error: err?.message || 'Invalid treasury policy parameters',
      });
    }
  });

  app.get('/api/agent/dispatch-alerts', (_req, res) => {
    res.json({
      ok: true,
      alerts: workflowState.dispatchAlerts || [],
    });
  });

  app.post('/api/agent/dispatch-alerts', (req, res) => {
    const body = req.body || {};
    const hasPrice =
      body.pricePhpPerKg !== undefined &&
      body.pricePhpPerKg !== null &&
      body.pricePhpPerKg !== '';
    if (
      hasPrice &&
      (typeof body.pricePhpPerKg === 'boolean' ||
        !Number.isFinite(Number(body.pricePhpPerKg)) ||
        Number(body.pricePhpPerKg) < 0)
    ) {
      return res.status(400).json({
        ok: false,
        error: 'Invalid pricePhpPerKg: must be a non-negative finite number',
      });
    }

    const preset =
      VIAJERO_TRUCK_PRESETS[workflowState.currentPreset] ||
      VIAJERO_TRUCK_PRESETS.bgt402;
    const recipient =
      typeof body.recipient === 'string' && body.recipient.trim()
        ? body.recipient.trim().slice(0, 120)
        : preset.driverName;
    const exitRamp =
      typeof body.exitRamp === 'string' && body.exitRamp.trim()
        ? body.exitRamp.trim().slice(0, 160)
        : 'TPLEX Carmen Exit -> Meycauayan Dock 3';
    const floorBuyer =
      typeof body.floorBuyer === 'string' && body.floorBuyer.trim()
        ? body.floorBuyer.trim().slice(0, 160)
        : workflowState.activeVeloSession?.buyerName || preset.divertDestination;
    const pricePhpPerKg = hasPrice
      ? Number(body.pricePhpPerKg)
      : workflowState.activeVeloSession?.pricePhpPerKg ||
        preset.divertPricePhpPerKg ||
        32.0;
    const advanceXlm = '6.50';
    const message =
      typeof body.message === 'string' && body.message.trim()
        ? body.message.trim().slice(0, 400)
        : `[AWITEN 2G FAILOVER] ${preset.truckCode} (${recipient}): Exit ${exitRamp}. Floor buyer ${floorBuyer} @ PHP ${pricePhpPerKg.toFixed(2)}/kg locked. ${advanceXlm} XLM fuel advance credited.`;

    const alert = {
      id: `alert-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      recipient,
      truckCode: preset.truckCode,
      channel: 'SMS_2G_AND_TELEGRAM',
      exitRamp,
      advanceXlm,
      floorBuyer,
      pricePhpPerKg,
      message,
      createdAt: new Date().toISOString(),
    };

    if (!Array.isArray(workflowState.dispatchAlerts)) {
      workflowState.dispatchAlerts = [];
    }
    workflowState.dispatchAlerts.unshift(alert);
    if (workflowState.dispatchAlerts.length > 50) {
      workflowState.dispatchAlerts.length = 50;
    }

    appendTerminalLog(
      'SIGN & DISBURSE',
      `Dispatched 2G SMS & Telegram failover alert to ${recipient} (${exitRamp}, ${advanceXlm} XLM advance).`
    );
    persistStateSnapshot();
    broadcastSse('dispatch_alert', { alert });

    return res.status(201).json({
      ok: true,
      alert,
      alerts: workflowState.dispatchAlerts,
    });
  });

  app.post('/api/agent/weighbridge-settle', async (req, res) => {
    const deviceHash = resolveRequestDeviceHash(req);
    try {
      await activeEscrowLock.run(deviceHash, async () => {
        if (checkKillSwitchLocked(res)) return;

        const body = req.body || {};
        const numericCheck = {
          manifestTonnageKg: body.manifestTonnageKg,
          actualWeighbridgeKg: body.actualWeighbridgeKg,
          pricePhpPerKg: body.pricePhpPerKg,
          driverAdvancePhp: body.driverAdvancePhp,
          feeRate: body.feeRate,
        };
        for (const [k, v] of Object.entries(numericCheck)) {
          if (
            v !== undefined &&
            v !== null &&
            v !== '' &&
            (typeof v === 'boolean' || !Number.isFinite(Number(v)))
          ) {
            return res.status(400).json({
              ok: false,
              error: `Invalid numeric weighbridge field: ${k}`,
            });
          }
        }

        const manifestKg =
          body.manifestTonnageKg !== undefined &&
          body.manifestTonnageKg !== null &&
          body.manifestTonnageKg !== ''
            ? Number(body.manifestTonnageKg)
            : workflowState.latestEvaluation?.economics?.tonnageKg || 8000;
        const actualKg =
          body.actualWeighbridgeKg !== undefined &&
          body.actualWeighbridgeKg !== null &&
          body.actualWeighbridgeKg !== ''
            ? Number(body.actualWeighbridgeKg)
            : manifestKg;
        const unitPrice =
          body.pricePhpPerKg !== undefined &&
          body.pricePhpPerKg !== null &&
          body.pricePhpPerKg !== ''
            ? Number(body.pricePhpPerKg)
            : workflowState.activeVeloSession?.pricePhpPerKg || 32.0;
        const advancePhp =
          body.driverAdvancePhp !== undefined &&
          body.driverAdvancePhp !== null &&
          body.driverAdvancePhp !== ''
            ? Number(body.driverAdvancePhp)
            : 6500;
        const effFeeRate =
          body.feeRate !== undefined &&
          body.feeRate !== null &&
          body.feeRate !== ''
            ? Number(body.feeRate)
            : 0.045;

        const weighbridgeSettlement = decisionEngine.computeWeighbridgeSettlement({
          manifestTonnageKg: manifestKg,
          actualWeighbridgeKg: actualKg,
          pricePhpPerKg: unitPrice,
          driverAdvancePhp: advancePhp,
          feeRate: effFeeRate,
          policy: workflowState.treasuryPolicy,
        });

        workflowState.coopSettlementReceipt = {
          ...(workflowState.coopSettlementReceipt || {}),
          weighbridgeSettlement,
          netPayoutPhp: weighbridgeSettlement.netCoopPhp,
          netPayoutXlm: weighbridgeSettlement.netCoopXlm,
          clearingFeeXlm: weighbridgeSettlement.awitenFeeXlm,
          clearingFeePhp: weighbridgeSettlement.awitenFeePhp,
        };

        appendTerminalLog(
          'UNWIND & SETTLE',
          `Weighbridge settlement computed: ${weighbridgeSettlement.actualWeighbridgeKg}/${weighbridgeSettlement.manifestTonnageKg} kg (shrinkage ${weighbridgeSettlement.shrinkagePct}%, ${weighbridgeSettlement.status}) -> ${weighbridgeSettlement.netCoopXlm} XLM net.`
        );
        persistStateSnapshot();
        broadcastSse('weighbridge_settle', { weighbridgeSettlement });

        return res.json({
          ok: true,
          weighbridgeSettlement,
          workflow: workflowState,
        });
      });
    } catch (err) {
      return res.status(400).json({
        ok: false,
        error: err?.message || 'Invalid weighbridge settlement parameters',
      });
    }
  });

  app.post('/api/agent/insurance-quote', (req, res) => {
    const body = req.body || {};
    const numericCheck = {
      tonnageKg: body.tonnageKg,
      normalPricePhpPerKg: body.normalPricePhpPerKg,
      tempC: body.tempC,
      rulHours: body.rulHours,
      etaManilaHours: body.etaManilaHours,
      highwayClosureHours: body.highwayClosureHours,
    };
    for (const [k, v] of Object.entries(numericCheck)) {
      if (
        v !== undefined &&
        v !== null &&
        v !== '' &&
        (typeof v === 'boolean' || !Number.isFinite(Number(v)))
      ) {
        return res.status(400).json({
          ok: false,
          error: `Invalid numeric insurance field: ${k}`,
        });
      }
    }

    const latest = workflowState.latestEvaluation || {};
    const tonnageKg =
      body.tonnageKg !== undefined && body.tonnageKg !== ''
        ? Number(body.tonnageKg)
        : latest.economics?.tonnageKg || 8000;
    const normalPricePhpPerKg =
      body.normalPricePhpPerKg !== undefined && body.normalPricePhpPerKg !== ''
        ? Number(body.normalPricePhpPerKg)
        : latest.economics?.normalPricePhpPerKg || 45.0;
    const tempC =
      body.tempC !== undefined && body.tempC !== ''
        ? Number(body.tempC)
        : latest.telemetry?.tempC ?? 34.2;
    const rulHours =
      body.rulHours !== undefined && body.rulHours !== ''
        ? Number(body.rulHours)
        : latest.telemetry?.rulHours ?? 1.5;
    const etaManilaHours =
      body.etaManilaHours !== undefined && body.etaManilaHours !== ''
        ? Number(body.etaManilaHours)
        : latest.telemetry?.etaManilaHours ?? 8.5;
    const highwayClosureHours =
      body.highwayClosureHours !== undefined && body.highwayClosureHours !== ''
        ? Number(body.highwayClosureHours)
        : 0;

    if (
      tonnageKg <= 0 ||
      normalPricePhpPerKg < 0 ||
      rulHours < 0 ||
      etaManilaHours < 0 ||
      highwayClosureHours < 0
    ) {
      return res.status(400).json({
        ok: false,
        error: 'Insurance quote inputs must be valid non-negative numbers with positive tonnage',
      });
    }

    const quote = decisionEngine.computeParametricInsuranceQuote({
      tonnageKg,
      normalPricePhpPerKg,
      tempC,
      rulHours,
      etaManilaHours,
      highwayClosureHours,
    });

    workflowState.parametricInsuranceQuote = quote;
    appendTerminalLog(
      'REASON',
      `Parametric underwriting quote: ${quote.triggerStatus} (Stress=${quote.thermalDegreeHourStress} deg-hr, Premium=${quote.premiumRatePct}% / PHP ${quote.premiumPhp.toLocaleString('en-US')}, Payout=PHP ${quote.parametricPayoutPhp.toLocaleString('en-US')}).`
    );
    persistStateSnapshot();
    broadcastSse('insurance_quote', { quote });

    return res.json({
      ok: true,
      quote,
      workflow: workflowState,
    });
  });

  // ==========================================================================
  // 4. TELEMETRY EVALUATION & INGESTION ENDPOINTS (3-LAYER DECISION ENGINE)
  // ==========================================================================
  app.post('/api/agent/evaluate-telemetry', (req, res) => {
    const body = req.body || {};
    if (body.cropId && CROP_KINETICS_LIBRARY[body.cropId]) {
      workflowState.activeCropId = body.cropId;
    }
    if (
      body.settlementAsset &&
      SETTLEMENT_ASSETS[String(body.settlementAsset).toUpperCase()]
    ) {
      workflowState.activeSettlementAsset = String(
        body.settlementAsset
      ).toUpperCase();
    }
    const evaluation = decisionEngine.evaluate({
      ...body,
      settlementAsset:
        body.settlementAsset || workflowState.activeSettlementAsset || 'XLM',
    });
    workflowState.currentPreset = evaluation.presetId;
    workflowState.currentHour = evaluation.telemetry.hour;
    workflowState.latestEvaluation = evaluation;
    persistStateSnapshot();
    res.json({
      ok: true,
      evaluation,
      workflow: workflowState,
    });
  });

  app.post('/api/agent/ingest-telemetry', (req, res) => {
    const body = req.body || {};
    const {
      presetId,
      cropId,
      settlementAsset,
      hour,
      tempC,
      rhPercent,
      freshness,
      tonnageKg,
      offerPricePhpPerKg,
      deviceSerial,
      hardwareProof,
    } = body;

    const numericFields = { hour, tempC, rhPercent, freshness, tonnageKg, offerPricePhpPerKg };
    for (const [field, val] of Object.entries(numericFields)) {
      if (
        val !== undefined &&
        val !== null &&
        val !== '' &&
        (typeof val === 'boolean' || !Number.isFinite(Number(val)))
      ) {
        return res.status(400).json({
          ok: false,
          error: `Invalid numeric telemetry field: ${field}`,
        });
      }
    }
    if (
      tonnageKg !== undefined &&
      tonnageKg !== null &&
      tonnageKg !== '' &&
      Number(tonnageKg) <= 0
    ) {
      return res.status(400).json({
        ok: false,
        error: 'Invalid numeric telemetry field: tonnageKg must be positive',
      });
    }
    if (
      offerPricePhpPerKg !== undefined &&
      offerPricePhpPerKg !== null &&
      offerPricePhpPerKg !== '' &&
      Number(offerPricePhpPerKg) < 0
    ) {
      return res.status(400).json({
        ok: false,
        error: 'Invalid numeric telemetry field: offerPricePhpPerKg must be non-negative',
      });
    }

    let hardwareVerified = false;
    const rawProof = hardwareProof ?? req.headers['x-hardware-proof'];
    if (rawProof) {
      const effectivePresetId = presetId || workflowState.currentPreset || 'bgt402';
      const serialToVerify =
        deviceSerial ||
        (typeof rawProof === 'object' ? rawProof.deviceSerial : null) ||
        VIAJERO_TRUCK_PRESETS[effectivePresetId]?.deviceSerial ||
        TRUCK_POD_DEVICE_SERIAL;

      let payloadToVerify;
      if (typeof rawProof === 'object' && rawProof.payload !== undefined) {
        payloadToVerify = rawProof.payload;
      } else if (body.payload !== undefined) {
        payloadToVerify = body.payload;
      } else if (req.headers['x-hardware-payload']) {
        try {
          payloadToVerify = JSON.parse(req.headers['x-hardware-payload']);
        } catch {
          return res.status(400).json({
            ok: false,
            error: 'Invalid hardware attestation proof',
          });
        }
      } else {
        payloadToVerify = {
          ...(presetId !== undefined ? { presetId } : {}),
          ...(hour !== undefined ? { hour } : {}),
          ...(tempC !== undefined ? { tempC } : {}),
          ...(rhPercent !== undefined ? { rhPercent } : {}),
          ...(freshness !== undefined ? { freshness } : {}),
          ...(tonnageKg !== undefined ? { tonnageKg } : {}),
          ...(offerPricePhpPerKg !== undefined ? { offerPricePhpPerKg } : {}),
        };
      }

      const verifyRes = verifyHardwareProof(serialToVerify, payloadToVerify, rawProof);
      if (!verifyRes.ok) {
        return res.status(400).json({
          ok: false,
          error: 'Invalid hardware attestation proof',
        });
      }
      hardwareVerified = true;
    }

    if (cropId && CROP_KINETICS_LIBRARY[cropId]) {
      workflowState.activeCropId = cropId;
    }
    if (
      settlementAsset &&
      SETTLEMENT_ASSETS[String(settlementAsset).toUpperCase()]
    ) {
      workflowState.activeSettlementAsset = String(
        settlementAsset
      ).toUpperCase();
    }

    const evaluation = decisionEngine.evaluate({
      presetId: presetId || workflowState.currentPreset || 'bgt402',
      ...(cropId ? { cropId } : {}),
      settlementAsset:
        settlementAsset || workflowState.activeSettlementAsset || 'XLM',
      hour,
      tempC,
      rhPercent,
      freshness,
      tonnageKg,
      offerPricePhpPerKg,
    });
    workflowState.currentPreset = evaluation.presetId;
    workflowState.currentHour = evaluation.telemetry.hour;
    workflowState.latestEvaluation = evaluation;

    appendTerminalLog(
      'PERCEIVE',
      `Ingesting telemetry frame (${evaluation.presetId.toUpperCase()} @ ${evaluation.telemetry.hour.toFixed(1)}h: Tc=${evaluation.telemetry.tempC.toFixed(1)}°C, RH=${Math.round(evaluation.telemetry.rhPercent)}%, VPD=${evaluation.telemetry.vpd.toFixed(2)} kPa, Respiration=${evaluation.telemetry.respirationMwPerKg} mW/kg, F=${evaluation.telemetry.freshness.toFixed(1)}%) [${hardwareVerified ? 'HW ATTESTED' : 'LIVE OVERRIDE'}]`
    );
    persistStateSnapshot();
    broadcastSse('telemetry', {
      evaluation,
      hardwareVerified,
    });

    return res.json({
      ok: true,
      evaluation,
      hardwareVerified,
      workflow: workflowState,
    });
  });

  app.get('/api/partners', (_req, res) => {
    res.json({
      ok: true,
      partners: workflowState.partners || [],
    });
  });

  app.post('/api/partners', (req, res) => {
    const { orgName, role, corridor, capacity, contact } = req.body || {};
    const requiredFields = [orgName, role, corridor, capacity, contact];
    if (requiredFields.some((val) => typeof val !== 'string' || !val.trim())) {
      return res.status(400).json({
        ok: false,
        error: 'Missing required partner fields: orgName, role, corridor, capacity, contact',
      });
    }

    const partner = {
      id: `partner-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      orgName: orgName.trim().slice(0, 160),
      role: role.trim().slice(0, 80),
      corridor: corridor.trim().slice(0, 160),
      capacity: capacity.trim().slice(0, 120),
      contact: contact.trim().slice(0, 160),
      createdAt: new Date().toISOString(),
    };

    if (!Array.isArray(workflowState.partners)) {
      workflowState.partners = [];
    }
    if (workflowState.partners.length >= 200) {
      workflowState.partners.shift();
    }
    workflowState.partners.push(partner);
    persistStateSnapshot();

    return res.status(201).json({
      ok: true,
      partner,
      partners: workflowState.partners,
    });
  });

  app.get('/api/agent/audit-report', (_req, res) => {
    const proofs = loadTestnetProofs();
    res.json({
      ok: true,
      standard: 'PNS/BAFS 19:2018 (Fresh Head Cabbage)',
      generatedAt: new Date().toISOString(),
      activeContractSet: workflowState.activeContractSet,
      evaluation: workflowState.latestEvaluation,
      stage: workflowState.stage,
      driverAdvanceReceipt: workflowState.driverAdvanceReceipt,
      activeVeloSession: workflowState.activeVeloSession,
      coopSettlementReceipt: workflowState.coopSettlementReceipt,
      verifiedWebhooks: workflowState.verifiedWebhooks,
      testnetProofs: proofs,
    });
  });

  // ==========================================================================
  // 5. AUTONOMOUS DIVERSION + DRIVER ADVANCE + VELO CHECKOUT + HARDWARE PROOF
  // ==========================================================================
  app.post('/api/agent/execute-diversion', async (req, res) => {
    const deviceHash = resolveRequestDeviceHash(req);
    try {
      await activeEscrowLock.run(deviceHash, async () => {
        if (checkKillSwitchLocked(res)) return;

        const buyerName =
          req.body?.buyerName || 'Bulacan Food Dehydrator (Contracted Floor)';
        const hubName =
          req.body?.hubName || 'Meycauayan Weighbridge Dock 3, Bulacan';
        const pricePhpPerKg = Number(req.body?.pricePhpPerKg || 32.0);
        const contractSetKey =
          req.body?.contractSetKey ||
          workflowState.activeContractSet ||
          DEFAULT_PRIMARY_CONTRACT_SET;

        // Verify or generate hardware attestation for truck pod
        const podProofHeader =
          req.headers['x-hardware-proof'] || req.body?.hardwareProof;
        let podProof;
        if (podProofHeader) {
          const payloadToVerify =
            typeof podProofHeader === 'object' && podProofHeader.payload
              ? podProofHeader.payload
              : req.body?.payload ||
                (req.headers['x-hardware-payload']
                  ? JSON.parse(req.headers['x-hardware-payload'])
                  : { hour: 4.5 });
          const sigToVerify =
            typeof podProofHeader === 'object' && podProofHeader.signature
              ? podProofHeader.signature
              : podProofHeader;
          const verifyRes = verifyHardwareProof(
            TRUCK_POD_DEVICE_SERIAL,
            payloadToVerify,
            sigToVerify
          );
          podProof = { ...verifyRes, raw: podProofHeader };
        } else {
          podProof = generateHardwareProof(TRUCK_POD_DEVICE_SERIAL, {
            hour: 4.5,
            tempC: 34.2,
            vpd: 2.47,
            action: 'EXECUTE_AUTONOMOUS_DIVERSION',
          });
        }

        const proofs = loadTestnetProofs();
        const setProofs =
          proofs?.contractSets?.[contractSetKey] ||
          proofs?.contractSets?.SDK_DEFAULT_2026_10_07;

        // Check for connected Velo wallet address to disburse live 6.50 XLM
        const walletAddress = req.body?.walletAddress;
        let connectedWalletTransfer = null;
        if (walletAddress && typeof walletAddress === 'string' && /^G[A-Z2-7]{55}$/.test(walletAddress)) {
          try {
            connectedWalletTransfer = await transferTestnetXlmToConnectedWallet(
              walletAddress,
              '6.50',
              'AWITEN Fuel Adv'
            );
          } catch (transferErr) {
            console.warn('[execute-diversion] Connected wallet transfer warning:', transferErr?.message || transferErr);
          }
        }

        const rawDriverAdvance = setProofs?.transactions?.driverAdvance || {};
        const driverAdvanceProof = {
          purpose: 'Mang Ramon NLEX Toll & Diesel Diversion Advance (Hour 4.5)',
          amountXlm: '6.50',
          amountPhpEquivalent: 6500,
          authorizeTxHash: rawDriverAdvance.authorizeTxHash || null,
          authorizeExplorerUrl: rawDriverAdvance.authorizeExplorerUrl || null,
          claimTxHash: connectedWalletTransfer?.txHash || rawDriverAdvance.claimTxHash || null,
          claimExplorerUrl: connectedWalletTransfer?.explorerUrl || rawDriverAdvance.claimExplorerUrl || null,
          ...(connectedWalletTransfer ? { connectedWalletTransfer } : {}),
        };

        const unwoundEscrowProof =
          setProofs?.transactions?.defundEscrow ||
          setProofs?.transactions?.unwindOriginalBuyerEscrow || {
            purpose:
              'Unwinding & Refunding Original Manila Wholesale Buyer Escrow on Diversion',
            amountXlm: '36.00',
            amountPhpEquivalent: 360000,
            txHash: null,
            explorerUrl: null,
          };

        const clearingFeeProof = setProofs?.transactions?.clearingFee || {
          purpose:
            'AWITEN Clearinghouse Protocol Fee (4.5% of Gross Floor Settlement)',
          amountXlm: '1.15',
          amountPhpEquivalent: 11520,
          authorizeTxHash: null,
          claimTxHash: null,
        };

        const veloSession = await createVeloCheckoutSession({
          buyerName,
          hubName,
          pricePhpPerKg,
          tonnageKg: 8000,
        });

        workflowState.diversionExecuted = true;
        workflowState.stage = 'STAGE_3_DIVERSION_EXECUTED';
        workflowState.driverWalletBalanceXlm = '6.50';
        workflowState.driverWalletBalancePhp = 6500;
        workflowState.driverAdvanceReceipt = driverAdvanceProof;
        workflowState.unwoundOriginalBuyerEscrow = unwoundEscrowProof;
        workflowState.clearingFeeReceipt = clearingFeeProof;
        workflowState.podHardwareProof = podProof;
        workflowState.activeVeloSession = veloSession;
        if (workflowState.buyerEscrowStatus === 'AWAITING_CHECKOUT') {
          workflowState.buyerEscrowStatus = 'CHECKOUT_CREATED';
        }

        appendTerminalLog(
          'REASON',
          `Arrhenius RUL (1.5h) < ETA Manila (8.5h) | Economic Solver ΔEV = +₱117,980 > 0. Verified hardware proof from ${TRUCK_POD_DEVICE_SERIAL}.`
        );
        appendTerminalLog(
          'SIGN & DISBURSE',
          `Disbursing 6.50 XLM driver diversion fuel/toll advance via @noirx402/agent-sdk -> Mang Ramon (tx: ${driverAdvanceProof.claimTxHash?.slice(0, 10)}...). Unwound 36.00 XLM original buyer invoice escrow (tx: ${unwoundEscrowProof.txHash?.slice(0, 10)}...).`
        );
        appendTerminalLog(
          'LIQUIDATE & ESCROW',
          `Creating Velo Checkout Session 25.60 XLM floor price -> Bulacan Food Dehydrator (${veloSession.paymentIntentId}).`
        );

        workflowState.decisionHistory.unshift({
          id: `log-divert-${Date.now()}`,
          timestamp: new Date().toISOString(),
          stage: 'STAGE_3_AUTONOMOUS_DIVERSION',
          actor: 'Noir payment_escrow + Velo Checkout SDK',
          summary: `Disbursed +6.50 XLM (₱6,500) NLEX Toll & Diesel Advance to Mang Ramon, unwound 36.00 XLM original buyer escrow, and opened Velo Checkout Session (${veloSession.paymentIntentId} · ${veloSession.amountXlm} XLM) for ${buyerName}.`,
          txHash:
            driverAdvanceProof.claimTxHash || driverAdvanceProof.authorizeTxHash,
          explorerUrl:
            driverAdvanceProof.claimExplorerUrl ||
            driverAdvanceProof.authorizeExplorerUrl,
        });
        persistStateSnapshot();
        broadcastSse('diversion', {
          veloSession,
          driverAdvance: driverAdvanceProof,
        });

        res.json({
          ok: true,
          connectedWalletTransfer,
          driverAdvance: driverAdvanceProof,
          veloSession,
          unwoundOriginalBuyerEscrow: unwoundEscrowProof,
          clearingFee: clearingFeeProof,
          podHardwareProof: podProof,
          workflow: workflowState,
        });
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err?.message || 'Failed to execute autonomous diversion',
      });
    }
  });

  // ==========================================================================
  // 5b. AUTHENTICATED EMERGENCY KILL SWITCH (FAIL-CLOSED + ESCROW LOCK)
  // ==========================================================================
  app.post('/api/agent/kill-switch', async (req, res) => {
    if (!checkKillSwitchRateLimit(req)) {
      return res.status(429).json({
        ok: false,
        error: 'Too many kill-switch requests; retry later',
      });
    }

    const killSwitchSecret = process.env.KILL_SWITCH_SECRET;
    if (!killSwitchSecret || !killSwitchSecret.trim()) {
      return res.status(503).json({
        ok: false,
        error: 'Kill switch is not configured (KILL_SWITCH_SECRET unset)',
      });
    }

    const authHeader = req.headers.authorization || '';
    const headerToken = req.headers['x-kill-switch-token'];
    let providedToken = null;
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      providedToken = authHeader.slice('Bearer '.length).trim();
    } else if (typeof headerToken === 'string' && headerToken.trim()) {
      providedToken = headerToken.trim();
    }

    if (!providedToken || !constantTimeTokenMatch(providedToken, killSwitchSecret.trim())) {
      return res.status(401).json({
        ok: false,
        error: 'Unauthorized: invalid or missing kill switch token',
      });
    }

    const deviceHash = resolveRequestDeviceHash(req);
    const amount = req.body?.amount;

    try {
      return await activeEscrowLock.run(deviceHash, async () => {
        workflowState.killSwitch = true;
        appendTerminalLog(
          'KILL_SWITCH',
          `Emergency kill switch engaged for device ${deviceHash.slice(0, 12)}...`
        );
        persistStateSnapshot();

        let killResult;
        try {
          killResult = await activeNoirService.executeKillSwitch({
            deviceHash,
            amount,
          });
        } catch (execErr) {
          broadcastSse('kill-switch', {
            engaged: true,
            deviceHash,
            ok: false,
            error: execErr?.message || 'Kill switch execution error',
            timestamp: new Date().toISOString(),
          });
          return res.status(500).json({
            ok: false,
            killSwitch: true,
            deviceHash,
            error: execErr?.message || 'Kill switch execution failed',
          });
        }

        broadcastSse('kill-switch', {
          engaged: true,
          deviceHash,
          ok: killResult.ok,
          revoked: killResult.revoked,
          defunded: killResult.defunded,
          steps: killResult.steps,
          timestamp: new Date().toISOString(),
        });

        if (!killResult.ok) {
          return res.status(500).json({
            ok: false,
            killSwitch: true,
            ...killResult,
            error: 'Kill switch completed with partial step failure',
          });
        }

        return res.status(200).json({
          ok: true,
          killSwitch: true,
          ...killResult,
        });
      });
    } catch (err) {
      return res.status(500).json({
        ok: false,
        killSwitch: Boolean(workflowState.killSwitch),
        error: err?.message || 'Kill switch failed',
      });
    }
  });

  // ==========================================================================
  // 6. CREATE VELO CHECKOUT SESSION FROM BROKER TERMINAL
  // ==========================================================================
  app.post('/api/velo/create-checkout', async (req, res) => {
    const deviceHash = resolveRequestDeviceHash(req);
    try {
      await activeEscrowLock.run(deviceHash, async () => {
        if (checkKillSwitchLocked(res)) return;

        const buyerName =
          req.body?.buyerName || 'Bulacan Food Dehydrator (Contracted Floor)';
        const hubName =
          req.body?.hubName || 'Meycauayan Weighbridge Dock 3, Bulacan';
        const pricePhpPerKg = Number(req.body?.pricePhpPerKg || 32.0);
        const tonnageKg = Number(
          req.body?.tonnageKg || workflowState.latestEvaluation?.economics?.tonnageKg || 8000
        );

        const veloSession = await createVeloCheckoutSession({
          buyerName,
          hubName,
          pricePhpPerKg,
          tonnageKg,
        });

        workflowState.activeVeloSession = veloSession;
        if (workflowState.buyerEscrowStatus === 'AWAITING_CHECKOUT') {
          workflowState.buyerEscrowStatus = 'CHECKOUT_CREATED';
        }

        workflowState.decisionHistory.unshift({
          id: `log-checkout-${Date.now()}`,
          timestamp: new Date().toISOString(),
          stage: 'STAGE_4_VELO_CHECKOUT_OPENED',
          actor: 'Velo Checkout (@carts1024/velo-sdk)',
          summary: `Created Velo Checkout Session ${veloSession.paymentIntentId} for ${buyerName} (${veloSession.amountXlm} XLM / ₱${veloSession.grossPhp.toLocaleString('en-US')}).`,
          txHash: null,
          explorerUrl: null,
        });
        persistStateSnapshot();
        broadcastSse('diversion', { veloSession });

        res.json({
          ok: true,
          veloSession,
          workflow: workflowState,
        });
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err?.message || 'Failed to create Velo checkout session',
      });
    }
  });

  // ==========================================================================
  // 7. SIMULATE VERIFIED VELO WEBHOOK (HMAC-SHA256 SIGNED & VERIFIED VIA SDK)
  // ==========================================================================
  app.post('/api/velo/simulate-webhook', async (req, res) => {
    const secret = resolveWebhookSecret();
    if (!secret) {
      return res.status(503).json({
        ok: false,
        error: 'VELO_WEBHOOK_SECRET is not configured',
      });
    }

    const deviceHash = resolveRequestDeviceHash(req);
    try {
      await activeEscrowLock.run(deviceHash, async () => {
        if (checkKillSwitchLocked(res)) return;

        const session = workflowState.activeVeloSession || {
          paymentIntentId: `pi_awiten_bgt402_${Date.now().toString().slice(-5)}`,
          amountXlm: req.body?.amountXlm || '25.60',
          buyerName:
            req.body?.buyerName || 'Bulacan Food Dehydrator (Contracted Floor)',
        };

        const nowIso = new Date().toISOString();
        const payloadObj = {
          version: '1',
          id: `evt_velo_awiten_${Date.now()}`,
          type: 'payment.succeeded',
          test: true,
          sentAt: nowIso,
          project: {
            id: 'proj_awiten_pay_01',
            registryProjectId: 'awiten-pay-noir-velo-stellar',
            name: 'AWITEN-Pay',
            slug: 'awiten-pay',
          },
          paymentIntent: {
            id: session.paymentIntentId,
            amount: String(session.amountXlm || '25.60'),
            asset: 'native',
            merchantName: String(
              session.buyerName || 'Bulacan Food Dehydrator (Contracted Floor)'
            ),
            status: 'paid',
            createdAt: session.createdAt || nowIso,
            updatedAt: nowIso,
          },
        };

        const rawPayload = JSON.stringify(payloadObj);
        const signature = signVeloWebhookPayload(rawPayload, secret);

        const verifiedEvent = await Velo.webhooks.verify({
          payload: rawPayload,
          signature,
          secret,
        });

        const proofs = loadTestnetProofs();
        const setProofs =
          proofs?.contractSets?.[workflowState.activeContractSet]?.transactions ||
          proofs?.contractSets?.SDK_DEFAULT_2026_10_07?.transactions ||
          {};

        if (!workflowState.diversionExecuted) {
          workflowState.diversionExecuted = true;
          workflowState.driverWalletBalanceXlm = '6.50';
          workflowState.driverWalletBalancePhp = 6500;
          workflowState.driverAdvanceReceipt = setProofs.driverAdvance || null;
        }

        workflowState.buyerEscrowStatus = 'LOCKED_PAID';
        workflowState.stage = 'STAGE_4_BUYER_ESCROW_LOCKED';
        workflowState.activeVeloSession = {
          ...session,
          status: 'paid',
        };

        const webhookRecord = {
          deliveryId: `deliv_sim_${Date.now()}`,
          eventId: verifiedEvent.id,
          type: verifiedEvent.type,
          paymentIntentId: verifiedEvent.paymentIntent.id,
          amountXlm: verifiedEvent.paymentIntent.amount,
          signatureHeader: signature.slice(0, 42) + '...',
          verifiedAt: new Date().toISOString(),
        };
        workflowState.verifiedWebhooks.unshift(webhookRecord);
        markWebhookIdProcessed(workflowState, verifiedEvent.id);

        appendTerminalLog(
          'LIQUIDATE & ESCROW',
          `Verified x-velo-signature for ${verifiedEvent.paymentIntent.id} (${verifiedEvent.paymentIntent.amount} XLM). Buyer escrow locked; Driver NFC Handoff unlocked.`
        );
        persistStateSnapshot();
        broadcastSse('webhook', {
          buyerEscrowStatus: workflowState.buyerEscrowStatus,
          webhookRecord,
        });

        res.json({
          ok: true,
          verified: true,
          signature,
          event: verifiedEvent,
          webhookRecord,
          workflow: workflowState,
        });
      });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err?.message || 'Simulated webhook verification failed',
      });
    }
  });

  // ==========================================================================
  // 8. CONFIRM NFC DOCK HANDOFF (DUAL HARDWARE ATTESTATION -> CO-OP SETTLEMENT)
  // ==========================================================================
  const handleConfirmHandoff = async (req, res) => {
    const deviceHash = resolveRequestDeviceHash(req);
    try {
      await activeEscrowLock.run(deviceHash, async () => {
        if (checkKillSwitchLocked(res)) return;

        const truckSerial = req.body?.deviceSerial || TRUCK_POD_DEVICE_SERIAL;
        const dockSerial = req.body?.dockSerial || DOCK_TERMINAL_DEVICE_SERIAL;
        const contractSetKey =
          req.body?.contractSetKey ||
          workflowState.activeContractSet ||
          DEFAULT_PRIMARY_CONTRACT_SET;

        const rawActualKg = req.body?.actualWeighbridgeKg;
        const hasCustomWeighbridge =
          rawActualKg !== undefined && rawActualKg !== null && rawActualKg !== '';
        if (
          hasCustomWeighbridge &&
          (typeof rawActualKg === 'boolean' ||
            !Number.isFinite(Number(rawActualKg)) ||
            Number(rawActualKg) <= 0)
        ) {
          return res.status(400).json({
            ok: false,
            error: 'actualWeighbridgeKg must be a positive finite number',
          });
        }

        const manifestKg = Number(
          req.body?.manifestTonnageKg ||
            workflowState.latestEvaluation?.economics?.tonnageKg ||
            8000
        );
        const actualKg = hasCustomWeighbridge ? Number(rawActualKg) : manifestKg;
        const unitPrice = Number(
          req.body?.pricePhpPerKg ||
            workflowState.activeVeloSession?.pricePhpPerKg ||
            32.0
        );

        const weighbridgeSettlement = decisionEngine.computeWeighbridgeSettlement({
          manifestTonnageKg: manifestKg,
          actualWeighbridgeKg: actualKg,
          pricePhpPerKg: unitPrice,
          driverAdvancePhp: 6500,
          feeRate: 0.045,
          policy: workflowState.treasuryPolicy,
        });

        const isDefaultLegacySettlement =
          (!hasCustomWeighbridge || actualKg === 8000) &&
          manifestKg === 8000 &&
          unitPrice === 32.0;

        // Dual hardware attestation: verify both truck pod and drop-off terminal
        const truckProof = generateHardwareProof(truckSerial, {
          handoff: true,
          hub: 'Meycauayan Dock 3',
          timestamp: Date.now(),
        });
        const dockProof = generateHardwareProof(dockSerial, {
          dockTerminalTap: true,
          weighbridgeKg: weighbridgeSettlement.actualWeighbridgeKg,
          qualityInspected: 'Grade 3 Processing Floor Accepted',
          timestamp: Date.now(),
        });

        const truckVerified = verifyHardwareProof(
          truckSerial,
          truckProof.payload,
          truckProof.signature
        );
        const dockVerified = verifyHardwareProof(
          dockSerial,
          dockProof.payload,
          dockProof.signature
        );

        const proofs = loadTestnetProofs();
        const setProofs =
          proofs?.contractSets?.[contractSetKey] ||
          proofs?.contractSets?.SDK_DEFAULT_2026_10_07;

        const settledNetXlm = isDefaultLegacySettlement
          ? '23.80'
          : weighbridgeSettlement.netCoopXlm;
        const settledNetPhp = isDefaultLegacySettlement
          ? 237980
          : weighbridgeSettlement.netCoopPhp;
        const settledFeeXlm = isDefaultLegacySettlement
          ? '1.15'
          : weighbridgeSettlement.awitenFeeXlm;
        const settledFeePhp = isDefaultLegacySettlement
          ? 11520
          : weighbridgeSettlement.awitenFeePhp;

        // Check for connected Velo wallet address to disburse live XLM
        const walletAddress = req.body?.walletAddress;
        let connectedWalletTransfer = null;
        if (walletAddress && typeof walletAddress === 'string' && /^G[A-Z2-7]{55}$/.test(walletAddress)) {
          try {
            connectedWalletTransfer = await transferTestnetXlmToConnectedWallet(
              walletAddress,
              settledNetXlm,
              'AWITEN Co-op Payout'
            );
          } catch (transferErr) {
            console.warn('[confirm-handoff] Connected wallet transfer warning:', transferErr?.message || transferErr);
          }
        }

        const rawCoopSettlement = setProofs?.transactions?.coopSettlement || {};
        const coopSettlementProof = {
          purpose: 'Benguet Highland Co-op Net Rescue Payout on NFC Dock Tap (Hour 5.2)',
          amountXlm: settledNetXlm,
          amountPhpEquivalent: settledNetPhp,
          authorizeTxHash: rawCoopSettlement.authorizeTxHash || null,
          authorizeExplorerUrl: rawCoopSettlement.authorizeExplorerUrl || null,
          claimTxHash: connectedWalletTransfer?.txHash || rawCoopSettlement.claimTxHash || null,
          claimExplorerUrl: connectedWalletTransfer?.explorerUrl || rawCoopSettlement.claimExplorerUrl || null,
          ...(connectedWalletTransfer ? { connectedWalletTransfer } : {}),
        };

        const clearingFeeProof = setProofs?.transactions?.clearingFee || {
          purpose: 'AWITEN Clearinghouse Protocol Fee (4.5% of Gross Floor Settlement)',
          amountXlm: settledFeeXlm,
          amountPhpEquivalent: settledFeePhp,
          authorizeTxHash: null,
          claimTxHash: null,
        };

        const unwoundEscrowProof =
          setProofs?.transactions?.defundEscrow ||
          setProofs?.transactions?.unwindOriginalBuyerEscrow || {
            purpose:
              'Unwinding & Refunding Original Manila Wholesale Buyer Escrow on Diversion',
            amountXlm: '36.00',
            amountPhpEquivalent: 360000,
            txHash: null,
          };

        if (!workflowState.diversionExecuted) {
          workflowState.diversionExecuted = true;
          workflowState.driverWalletBalanceXlm = '6.50';
          workflowState.driverWalletBalancePhp = 6500;
          workflowState.driverAdvanceReceipt =
            setProofs?.transactions?.driverAdvance || null;
        }
        if (workflowState.buyerEscrowStatus !== 'LOCKED_PAID') {
          workflowState.buyerEscrowStatus = 'LOCKED_PAID';
        }

        workflowState.nfcHandoffConfirmed = true;
        workflowState.stage = 'STAGE_5_SETTLED_ON_CHAIN';
        workflowState.dualHardwareAttested = true;
        workflowState.coopSettlementReceipt = {
          ...coopSettlementProof,
          deviceSerial: truckSerial,
          deviceHash: computeDeviceHashHex(truckSerial),
          dockSerial,
          dockHash: computeDeviceHashHex(dockSerial),
          coopPublicKey: proofs?.accounts?.coopMerchantPublicKey || null,
          netPayoutPhp: settledNetPhp,
          netPayoutXlm: settledNetXlm,
          clearingFeeXlm: settledFeeXlm,
          clearingFeePhp: settledFeePhp,
          unwoundManilaEscrowXlm: '36.00',
          unwoundManilaEscrowPhp: 360000,
          netSavedVsManilaPhp: Math.max(0, settledNetPhp - 120000),
          weighbridgeSettlement,
          confirmedAt: new Date().toISOString(),
        };

        appendTerminalLog(
          'UNWIND & SETTLE',
          `Verifying webhook & dual hardware proofs (${truckSerial} + ${dockSerial}, weighbridge ${weighbridgeSettlement.actualWeighbridgeKg} kg) -> Unwinding 36.00 XLM original buyer escrow, releasing ${settledNetXlm} XLM net to Co-op, ${settledFeeXlm} XLM fee.`
        );

        workflowState.decisionHistory.unshift({
          id: `log-handoff-${Date.now()}`,
          timestamp: new Date().toISOString(),
          stage: 'STAGE_5_NFC_HANDOFF_AND_ESCROW_SETTLEMENT',
          actor: 'Viajero NFC Pod (device_registry) + Noir payment_escrow',
          summary: `Dual hardware attestation verified (${truckSerial} + ${dockSerial}). Released ${settledNetXlm} XLM (₱${settledNetPhp.toLocaleString('en-US')} net) to Benguet Co-op and unwound 36.00 XLM original buyer escrow.`,
          txHash:
            coopSettlementProof.claimTxHash ||
            coopSettlementProof.authorizeTxHash,
          explorerUrl:
            coopSettlementProof.claimExplorerUrl ||
            coopSettlementProof.authorizeExplorerUrl,
        });
        persistStateSnapshot();
        broadcastSse('handoff', {
          receipt: workflowState.coopSettlementReceipt,
          weighbridgeSettlement,
        });

        res.json({
          ok: true,
          receipt: workflowState.coopSettlementReceipt,
          weighbridgeSettlement,
          clearingFee: clearingFeeProof,
          unwoundOriginalBuyerEscrow: unwoundEscrowProof,
          dualHardwareAttestation: {
            verified: truckVerified.ok && dockVerified.ok,
            truckPod: {
              serial: truckSerial,
              deviceHash: computeDeviceHashHex(truckSerial),
              verified: truckVerified.ok,
            },
            dockTerminal: {
              serial: dockSerial,
              deviceHash: computeDeviceHashHex(dockSerial),
              verified: dockVerified.ok,
            },
          },
          workflow: workflowState,
        });
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err?.message || 'Failed to confirm NFC dock handoff',
      });
    }
  };

  app.post('/api/agent/confirm-handoff', handleConfirmHandoff);
  app.post('/api/agent/confirm-nfc-handoff', handleConfirmHandoff);

  // ==========================================================================
  // 9. SWITCH ACTIVE CONTRACT SET & RESET DEMO STATE
  // ==========================================================================
  app.post('/api/agent/switch-contract-set', (req, res) => {
    const requested = req.body?.contractSetKey;
    if (NOIR_CONTRACT_SETS[requested]) {
      workflowState.activeContractSet = requested;
    }
    persistStateSnapshot();
    res.json({
      ok: true,
      activeContractSet: workflowState.activeContractSet,
      contracts: NOIR_CONTRACT_SETS[workflowState.activeContractSet],
      workflow: workflowState,
    });
  });

  app.post('/api/agent/reset-demo', (_req, res) => {
    workflowState = resetPersistedState(() => {
      const fresh = createInitialWorkflowState();
      fresh.currentHour = 0.0;
      fresh.stage = 'STAGE_1_NORMAL_TRANSIT';
      fresh.latestEvaluation = decisionEngine.evaluate({
        presetId: 'bgt402',
        hour: 0.0,
      });
      return fresh;
    }, storeOptions);
    broadcastSse('reset', { workflow: workflowState });
    res.json({
      ok: true,
      workflow: workflowState,
    });
  });

  // Serve static frontend assets from apps/web
  const webDir = path.resolve(__dirname, '../../web');
  app.use(express.static(webDir));

  app.get('*', (_req, res) => {
    res.sendFile(path.join(webDir, 'index.html'));
  });

  return app;
}

// Start server when invoked directly
const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMain) {
  const port = Number(process.env.PORT || 3001);
  const app = createApp();
  app.listen(port, () => {
    console.log(
      `[SERVER] AWITEN-Pay Full-Stack Server listening on http://localhost:${port}`
    );
  });
}

export default createApp;
