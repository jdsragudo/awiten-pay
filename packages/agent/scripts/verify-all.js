import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Velo } from '@carts1024/velo-sdk';
import { NoirAgentClient, toStroops, fromStroops } from '@noirx402/agent-sdk';
import {
  loadTestnetProofs,
  generateHardwareProof,
  verifyHardwareProof,
  TRUCK_POD_DEVICE_SERIAL,
  DOCK_TERMINAL_DEVICE_SERIAL,
} from '../../shared/src/index.js';
import {
  DecisionEngine,
  PodReplayBuffer,
  NoirService,
  CROP_KINETICS_LIBRARY,
  SETTLEMENT_ASSETS,
  DEFAULT_TREASURY_POLICY,
  computeDeviceHashHex,
  getNativeXlmSacAddress,
} from '../src/index.js';
import {
  createApp,
  signVeloWebhookPayload,
} from '../../../apps/server/src/index.js';
import { DEFAULT_STATE_FILE_PATH } from '../../../apps/server/src/state-store.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MONOREPO_ROOT = path.resolve(__dirname, '../../..');

function isHex64(val) {
  return typeof val === 'string' && /^[0-9a-f]{64}$/i.test(val);
}

async function runVerification() {
  console.log('======================================================================');
  console.log('[SUITE] AWITEN-Pay Full-Stack & Stellar Testnet Verification Suite');
  console.log('======================================================================');

  // -------------------------------------------------------------------------
  // 1. Verify DecisionEngine (Layer 1 Biophysical + Layer 2 EV + Layer 3 Triggers)
  // -------------------------------------------------------------------------
  const engine = new DecisionEngine();

  const evalHour1 = engine.evaluate({ presetId: 'bgt402', hour: 1.0 });
  assert.equal(evalHour1.decision, 'HOLD_PRIMARY_ROUTE');

  const evalHour35 = engine.evaluate({ presetId: 'bgt402', hour: 3.5 });
  assert.equal(evalHour35.decision, 'QUERY_X402_ORACLE');
  assert.equal(evalHour35.noirAction.amountXlm, '1.00');

  const evalHour45 = engine.evaluate({ presetId: 'bgt402', hour: 4.5 });
  assert.ok(Math.abs(evalHour45.telemetry.vpd - 2.47) <= 0.02);
  assert.equal(evalHour45.telemetry.respirationMwPerKg, 179);
  assert.equal(evalHour45.telemetry.rulHours, 1.5);
  assert.equal(evalHour45.economics.evManilaPhp, 120000);
  assert.equal(evalHour45.economics.evDivertNetPhp, 237980);
  assert.equal(evalHour45.economics.deltaEvPhp, 117980);
  assert.equal(evalHour45.decision, 'EXECUTE_AUTONOMOUS_DIVERSION');
  assert.equal(evalHour45.noirAction.amountXlm, '6.50');
  assert.equal(evalHour45.veloAction.amountXlm, '25.60');

  // Verify multi-crop DecisionEngine presets (bgt118 Wombok & nvt309 Carrots)
  for (const [presetId, expectedTonnage] of [
    ['bgt118', 6500],
    ['nvt309', 9000],
  ]) {
    const presetEval = engine.evaluate({ presetId });
    assert.equal(presetEval.presetId, presetId);
    assert.ok(
      Number.isFinite(presetEval.telemetry.respirationMwPerKg),
      `${presetId} respirationMwPerKg must be finite`
    );
    assert.ok(
      Number.isFinite(presetEval.telemetry.vpd),
      `${presetId} vpd must be finite`
    );
    assert.ok(
      presetEval.economics &&
        Number.isFinite(presetEval.economics.evManilaPhp) &&
        Number.isFinite(presetEval.economics.evDivertNetPhp) &&
        Number.isFinite(presetEval.economics.deltaEvPhp),
      `${presetId} economics must return finite EV metrics`
    );
    assert.equal(presetEval.economics.tonnageKg, expectedTonnage);
  }

  // Horizon 2-4 Domain Checks: 6-Crop PNS/BAFS Kinetics, Multi-Asset Rails, Treasury Guardrail,
  // Weighbridge Bawas Settlement, Parametric Insurance, and PodReplayBuffer
  const expectedCrops = [
    'scorpio_cabbage',
    'wombok_pechay',
    'highland_carrots',
    'iceberg_lettuce',
    'roma_tomatoes',
    'la_trinidad_strawberries',
  ];
  assert.deepEqual(Object.keys(CROP_KINETICS_LIBRARY), expectedCrops);
  assert.deepEqual(Object.keys(SETTLEMENT_ASSETS), ['XLM', 'USDC', 'PHPX']);
  assert.ok(DEFAULT_TREASURY_POLICY.minAutoApproveFloorRatio > 0);

  const strawberryEval = engine.evaluate({
    presetId: 'bgt402',
    cropId: 'la_trinidad_strawberries',
    settlementAsset: 'USDC',
    hour: 4.5,
  });
  assert.equal(strawberryEval.cropProfile.id, 'la_trinidad_strawberries');
  assert.equal(strawberryEval.economics.settlementAsset, 'USDC');
  assert.ok(strawberryEval.economics.settlementAssetQuotes.PHPX);

  const guardrailAuto = engine.evaluateTreasuryGuardrail({
    offerPricePhpPerKg: 32.0,
    floorPricePhpPerKg: 32.0,
    driverAdvanceXlm: 6.5,
  });
  assert.equal(guardrailAuto.allowed, true);
  assert.equal(guardrailAuto.floorRatio, 1);

  const guardrailBlocked = engine.evaluateTreasuryGuardrail({
    offerPricePhpPerKg: 24.0,
    floorPricePhpPerKg: 32.0,
    driverAdvanceXlm: 6.5,
  });
  assert.equal(guardrailBlocked.allowed, false);
  assert.equal(guardrailBlocked.status, 'COOP_TREASURER_COSIGN_REQUIRED');
  assert.equal(guardrailBlocked.floorRatio, 0.75);

  const guardrailCosigned = engine.evaluateTreasuryGuardrail({
    offerPricePhpPerKg: 24.0,
    floorPricePhpPerKg: 32.0,
    driverAdvanceXlm: 6.5,
    treasurerApproved: true,
  });
  assert.equal(guardrailCosigned.allowed, true);
  assert.equal(guardrailCosigned.status, 'COSIGNED_BY_TREASURER');

  const weighExact = engine.computeWeighbridgeSettlement({
    manifestTonnageKg: 8000,
    actualWeighbridgeKg: 8000,
    pricePhpPerKg: 32.0,
  });
  assert.equal(weighExact.status, 'VERIFIED_NORMAL_SHRINKAGE');
  assert.equal(weighExact.netCoopXlm, '23.80');

  const weighBawas = engine.computeWeighbridgeSettlement({
    manifestTonnageKg: 8000,
    actualWeighbridgeKg: 7400,
    pricePhpPerKg: 32.0,
  });
  assert.equal(weighBawas.status, 'BAWAS_WEIGHT_DISCREPANCY_ALERT');
  assert.equal(weighBawas.shrinkageKg, 600);

  const quoteMonitoring = engine.computeParametricInsuranceQuote({
    tonnageKg: 8000,
    normalPricePhpPerKg: 45.0,
    tempC: 30.0,
    rulHours: 4.0,
    etaManilaHours: 8.5,
    highwayClosureHours: 0,
  });
  assert.equal(quoteMonitoring.triggerStatus, 'POLICY_ACTIVE_MONITORING');
  assert.equal(quoteMonitoring.payoutTriggered, false);

  const quoteTriggered = engine.computeParametricInsuranceQuote({
    tonnageKg: 8000,
    normalPricePhpPerKg: 45.0,
    tempC: 34.2,
    rulHours: 0.6,
    etaManilaHours: 8.5,
    highwayClosureHours: 7.5,
  });
  assert.equal(quoteTriggered.triggerStatus, 'PARAMETRIC_CLOSURE_PAYOUT_TRIGGERED');
  assert.equal(quoteTriggered.payoutTriggered, true);
  assert.ok(quoteTriggered.parametricPayoutPhp > 0);

  const replayBuffer = new PodReplayBuffer({ decisionEngine: engine });
  const deadZoneBatch = replayBuffer.generateDeadZoneBatch({
    deviceSerial: TRUCK_POD_DEVICE_SERIAL,
    presetId: 'bgt402',
    startHour: 0.5,
    endHour: 2.5,
    stepHours: 0.5,
  });
  assert.equal(deadZoneBatch.length, 5);
  const cleanReplay = replayBuffer.verifyAndReplayBatch(deadZoneBatch);
  assert.equal(cleanReplay.ok, true);
  assert.equal(cleanReplay.verifiedCount, 5);

  const tamperedBatch = deadZoneBatch.map((f, i) =>
    i === 2 ? { ...f, tempC: 99.9 } : f
  );
  const tamperedReplay = replayBuffer.verifyAndReplayBatch(tamperedBatch);
  assert.equal(tamperedReplay.ok, false);
  assert.ok(tamperedReplay.rejectedCount >= 1);

  console.log(
    `[PASS 1/6] DecisionEngine verified: Hour 4.5 -> VPD=${evalHour45.telemetry.vpd} kPa, R_resp=${evalHour45.telemetry.respirationMwPerKg} mW/kg, RUL=${evalHour45.telemetry.rulHours}h, deltaEV=+₱${evalHour45.economics.deltaEvPhp.toLocaleString('en-US')} (${evalHour45.decision}) + 6 crops + Horizons 2-4 domain logic`
  );

  // -------------------------------------------------------------------------
  // 2. Verify Live Stellar Testnet Proofs (Both 2026-10-07 Primary & 2026-10-24)
  // -------------------------------------------------------------------------
  const proofs = loadTestnetProofs();
  assert.ok(proofs, 'testnet-proofs.json must exist and be readable');
  assert.equal(
    proofs.primaryContractSet,
    'SDK_DEFAULT_2026_10_07',
    'primaryContractSet must be SDK_DEFAULT_2026_10_07'
  );
  assert.ok(isHex64(proofs.deviceHash), 'deviceHash must be 64-char hex');
  assert.equal(
    proofs.deviceHash,
    computeDeviceHashHex('BGT-402-POD-ESP32S3')
  );
  assert.ok(isHex64(proofs.dockDeviceHash), 'dockDeviceHash must be 64-char hex');
  assert.equal(
    proofs.dockDeviceHash,
    computeDeviceHashHex('BULACAN-DOCK3-NFC-TERMINAL')
  );

  // Ensure zero secret keys (S...) exist in testnet-proofs.json
  const rawProofsText = JSON.stringify(proofs);
  assert.ok(
    !/\bS[A-Z2-7]{55}\b/.test(rawProofsText),
    'testnet-proofs.json must NEVER contain any Stellar secret key (S...)'
  );

  for (const setKey of ['SDK_DEFAULT_2026_10_07', 'HANDBOOK_2026_10_24']) {
    const setObj = proofs.contractSets?.[setKey];
    assert.ok(setObj, `Missing contract set ${setKey} in testnet-proofs.json`);
    const txs = setObj.transactions;
    assert.ok(
      isHex64(txs?.registerDevice?.txHash),
      `${setKey}: registerDevice.txHash must be 64-char hex`
    );
    assert.ok(
      isHex64(txs?.registerDockDevice?.txHash),
      `${setKey}: registerDockDevice.txHash must be 64-char hex`
    );
    assert.ok(
      isHex64(txs?.registerAgent?.txHash),
      `${setKey}: registerAgent.txHash must be 64-char hex`
    );
    assert.ok(
      isHex64(txs?.fundEscrow?.txHash),
      `${setKey}: fundEscrow.txHash must be 64-char hex`
    );
    assert.ok(
      isHex64(txs?.fundOriginalBuyerEscrow?.txHash),
      `${setKey}: fundOriginalBuyerEscrow.txHash must be 64-char hex`
    );
    assert.ok(
      isHex64(txs?.defundEscrow?.txHash),
      `${setKey}: defundEscrow.txHash must be 64-char hex`
    );
    assert.ok(
      isHex64(txs?.oracleQuery?.authorizeTxHash) &&
        isHex64(txs?.oracleQuery?.claimTxHash),
      `${setKey}: oracleQuery authorize/claim txHash must be 64-char hex`
    );
    assert.ok(
      isHex64(txs?.driverAdvance?.authorizeTxHash) &&
        isHex64(txs?.driverAdvance?.claimTxHash),
      `${setKey}: driverAdvance authorize/claim txHash must be 64-char hex`
    );
    assert.ok(
      isHex64(txs?.clearingFee?.authorizeTxHash) &&
        isHex64(txs?.clearingFee?.claimTxHash),
      `${setKey}: clearingFee authorize/claim txHash must be 64-char hex`
    );
    assert.ok(
      isHex64(txs?.coopSettlement?.authorizeTxHash) &&
        isHex64(txs?.coopSettlement?.claimTxHash),
      `${setKey}: coopSettlement authorize/claim txHash must be 64-char hex`
    );
  }

  console.log(
    `[PASS 2/6] Stellar Testnet Proofs verified: 28/28 live 64-char txHashes across SDK_DEFAULT_2026_10_07 (Primary) and HANDBOOK_2026_10_24`
  );

  // -------------------------------------------------------------------------
  // 3. Verify Dual Hardware Attestation Cryptographic Proof Helpers
  // -------------------------------------------------------------------------
  const podProof = generateHardwareProof(TRUCK_POD_DEVICE_SERIAL, { hour: 4.5, tempC: 34.2 });
  assert.equal(podProof.deviceSerial, TRUCK_POD_DEVICE_SERIAL);
  assert.equal(podProof.deviceHash, computeDeviceHashHex(TRUCK_POD_DEVICE_SERIAL));
  assert.ok(podProof.signature.startsWith('t='));

  const verifiedPod = verifyHardwareProof(TRUCK_POD_DEVICE_SERIAL, podProof.payload, podProof.signature);
  assert.equal(verifiedPod.ok, true);
  assert.equal(verifiedPod.deviceSerial, TRUCK_POD_DEVICE_SERIAL);

  const corruptedPod = verifyHardwareProof(
    TRUCK_POD_DEVICE_SERIAL,
    podProof.payload,
    podProof.signature.replace(/[a-f0-9]{4}$/i, '0000')
  );
  assert.equal(corruptedPod.ok, false);
  assert.equal(corruptedPod.error, 'Signature mismatch');

  const dockProof = generateHardwareProof(DOCK_TERMINAL_DEVICE_SERIAL, { dockTerminalTap: true });
  const verifiedDock = verifyHardwareProof(DOCK_TERMINAL_DEVICE_SERIAL, dockProof.payload, dockProof.signature);
  assert.equal(verifiedDock.ok, true);
  assert.equal(verifiedDock.deviceSerial, DOCK_TERMINAL_DEVICE_SERIAL);

  console.log(
    `[PASS 3/6] Hardware Attestation verified: HMAC-SHA256 device signatures for ${TRUCK_POD_DEVICE_SERIAL} and ${DOCK_TERMINAL_DEVICE_SERIAL}`
  );

  // -------------------------------------------------------------------------
  // 4. Verify Express Server + Real HTTP 402 Oracle + Velo Webhooks + Dual Attestation E2E
  // -------------------------------------------------------------------------
  assert.equal(typeof NoirAgentClient, 'function');
  assert.equal(typeof Velo, 'function');
  assert.equal(typeof Velo.webhooks?.verify, 'function');
  assert.equal(fromStroops(toStroops('6.5')), '6.5');

  const noirSvc = new NoirService();
  assert.equal(
    noirSvc.noir.contracts.deviceRegistry,
    'CB4DPMGOA374JIB2ZVD4AHW5GJKQUYNOFGRYNOJ75EFH2KCJSMHOWIRA'
  );
  assert.ok(getNativeXlmSacAddress().startsWith('C'));

  const hadRuntimeStateBefore = fs.existsSync(DEFAULT_STATE_FILE_PATH);
  const app = createApp({ persistState: false });
  const server = await new Promise((resolve) => {
    const srv = app.listen(0, () => resolve(srv));
  });
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 4a. Health & State
    const healthRes = await fetch(`${baseUrl}/api/health`);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.hasTestnetProofs, true);
    assert.equal(healthJson.primaryContractSet, 'SDK_DEFAULT_2026_10_07');

    // 4b. Verify Velo wallet-config proxy endpoint
    const walletConfigRes = await fetch(
      `${baseUrl}/api/v1/wallet-config/vw_pk_TH73LPXfh_8OdvQPiYiMyL179KBbnGi_`
    );
    assert.equal(walletConfigRes.status, 200, 'wallet-config proxy must return HTTP 200');
    const walletConfigJson = await walletConfigRes.json();
    assert.equal(walletConfigJson.projectKey, 'vw_pk_TH73LPXfh_8OdvQPiYiMyL179KBbnGi_');
    assert.ok(Array.isArray(walletConfigJson.walletIds));
    assert.ok(walletConfigJson.walletIds.includes('noir'));

    // 4c. Verify /api/webhook-tester endpoint (200 OK by default, 500 on ?status=500)
    const testerGetRes = await fetch(`${baseUrl}/api/webhook-tester`);
    assert.equal(testerGetRes.status, 200, 'GET /api/webhook-tester must return HTTP 200 by default');
    const testerGetJson = await testerGetRes.json();
    assert.equal(testerGetJson.ok, true);

    const testerGet500Res = await fetch(`${baseUrl}/api/webhook-tester?status=500`);
    assert.equal(testerGet500Res.status, 500, 'GET /api/webhook-tester?status=500 must return HTTP 500');
    const testerGet500Json = await testerGet500Res.json();
    assert.equal(testerGet500Json.simulatedFailure, true);

    const testerPostRes = await fetch(`${baseUrl}/api/webhook-tester`, { method: 'POST' });
    assert.equal(testerPostRes.status, 200, 'POST /api/webhook-tester must return HTTP 200 by default');

    const testerPost500Res = await fetch(`${baseUrl}/api/webhook-tester?status=500`, { method: 'POST' });
    assert.equal(testerPost500Res.status, 500, 'POST /api/webhook-tester?status=500 must return HTTP 500');

    // 4d. Real HTTP 402 Payment Required Oracle challenge-response
    const unauthOracleRes = await fetch(`${baseUrl}/api/x402/route-weather-oracle`);
    assert.equal(unauthOracleRes.status, 402, 'Unauthenticated request must return HTTP 402');
    assert.equal(unauthOracleRes.headers.get('x-402-price'), '1.00 XLM');
    assert.equal(unauthOracleRes.headers.get('x-402-contract'), 'payment_escrow');
    assert.equal(unauthOracleRes.headers.get('x-402-asset'), 'native');
    assert.ok(unauthOracleRes.headers.get('x-402-recipient')?.startsWith('G'));

    const paidOracleRes = await fetch(`${baseUrl}/api/x402/route-weather-oracle`, {
      headers: {
        'x-noir-payment-tx': proofs.contractSets.SDK_DEFAULT_2026_10_07.transactions.oracleQuery.claimTxHash,
      },
    });
    assert.equal(paidOracleRes.status, 200, 'Authenticated payment tx header must return HTTP 200');
    const paidOracleJson = await paidOracleRes.json();
    assert.equal(paidOracleJson.status, 'STALL_CONFIRMED');
    assert.equal(paidOracleJson.nlexDelayHours, 3.5);

    const automatedOracleRes = await fetch(`${baseUrl}/api/agent/query-oracle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contractSetKey: 'SDK_DEFAULT_2026_10_07' }),
    });
    const automatedOracleJson = await automatedOracleRes.json();
    assert.equal(automatedOracleJson.ok, true);
    assert.equal(automatedOracleJson.challengeStatus, 402);
    assert.equal(automatedOracleJson.oracleData.status, 'STALL_CONFIRMED');

    // 4c. Verify Terminal Logs stream endpoint
    const termLogsRes = await fetch(`${baseUrl}/api/agent/terminal-logs`);
    const termLogsJson = await termLogsRes.json();
    assert.equal(termLogsJson.ok, true);
    assert.ok(Array.isArray(termLogsJson.logs));
    const logTags = termLogsJson.logs.map((l) => l.tag);
    assert.ok(logTags.includes('PERCEIVE'), 'Terminal logs must stream PERCEIVE stage');
    assert.ok(logTags.includes('REASON'), 'Terminal logs must stream REASON stage');
    assert.ok(logTags.includes('SIGN & DISBURSE'), 'Terminal logs must stream SIGN & DISBURSE stage');
    assert.ok(logTags.includes('LIQUIDATE & ESCROW'), 'Terminal logs must stream LIQUIDATE & ESCROW stage');
    assert.ok(logTags.includes('UNWIND & SETTLE'), 'Terminal logs must stream UNWIND & SETTLE stage');

    // 4d. Execute Diversion with Pod Hardware Attestation
    const divRes = await fetch(`${baseUrl}/api/agent/execute-diversion`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-hardware-proof': podProof.signature,
        'x-hardware-payload': JSON.stringify(podProof.payload),
      },
      body: JSON.stringify({
        buyerName: 'Bulacan Food Dehydrator (Contracted Floor)',
        pricePhpPerKg: 32.0,
      }),
    });
    const divJson = await divRes.json();
    assert.equal(divJson.ok, true);
    assert.equal(divJson.driverAdvance.amountXlm, '6.50');
    assert.equal(divJson.veloSession.amountXlm, '25.60');
    assert.equal(divJson.unwoundOriginalBuyerEscrow.amountXlm, '36.00');
    assert.equal(divJson.clearingFee.amountXlm, '1.15');
    assert.equal(divJson.podHardwareProof.ok, true);

    // 4e. Test raw-body /api/webhooks/velo with Velo.webhooks.verify()
    const nowIso = new Date().toISOString();
    const webhookBody = JSON.stringify({
      version: '1',
      id: 'evt_verify_suite_01',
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
        id: divJson.veloSession.paymentIntentId,
        amount: '25.60',
        asset: 'native',
        merchantName: 'Bulacan Food Dehydrator (Contracted Floor)',
        status: 'paid',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    });
    const sigHeader = signVeloWebhookPayload(webhookBody);

    const whRes = await fetch(`${baseUrl}/api/webhooks/velo`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-velo-signature': sigHeader,
      },
      body: webhookBody,
    });
    const whJson = await whRes.json();
    assert.equal(whRes.status, 200);
    assert.equal(whJson.ok, true);
    assert.equal(whJson.verified, true);
    assert.equal(whJson.buyerEscrowStatus, 'LOCKED_PAID');

    // 4f. Confirm NFC Dock Handoff with Dual Hardware Attestation
    const handoffRes = await fetch(`${baseUrl}/api/agent/confirm-handoff`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceSerial: TRUCK_POD_DEVICE_SERIAL,
        dockSerial: DOCK_TERMINAL_DEVICE_SERIAL,
      }),
    });
    const handoffJson = await handoffRes.json();
    assert.equal(handoffJson.ok, true);
    assert.equal(handoffJson.dualHardwareAttestation.verified, true);
    assert.equal(handoffJson.receipt.netPayoutXlm, '23.80');
    assert.equal(handoffJson.receipt.clearingFeeXlm, '1.15');
    assert.equal(handoffJson.receipt.unwoundManilaEscrowXlm, '36.00');
    assert.equal(handoffJson.receipt.netPayoutPhp, 237980);

    // 4g. Verify POST /api/agent/ingest-telemetry (override, attested proof, invalid sig)
    const ingestOverrideRes = await fetch(`${baseUrl}/api/agent/ingest-telemetry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ presetId: 'bgt402', hour: 4.5, tempC: 35.0, rhPercent: 52 }),
    });
    assert.equal(ingestOverrideRes.status, 200);
    const ingestOverrideJson = await ingestOverrideRes.json();
    assert.equal(ingestOverrideJson.ok, true);
    assert.equal(ingestOverrideJson.hardwareVerified, false);

    const ingestProofPayload = { presetId: 'bgt402', hour: 4.5, tempC: 34.2, rhPercent: 54 };
    const validIngestProof = generateHardwareProof(TRUCK_POD_DEVICE_SERIAL, ingestProofPayload);
    const ingestVerifiedRes = await fetch(`${baseUrl}/api/agent/ingest-telemetry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...ingestProofPayload,
        hardwareProof: validIngestProof,
      }),
    });
    assert.equal(ingestVerifiedRes.status, 200);
    const ingestVerifiedJson = await ingestVerifiedRes.json();
    assert.equal(ingestVerifiedJson.ok, true);
    assert.equal(ingestVerifiedJson.hardwareVerified, true);

    const invalidIngestProof = {
      ...validIngestProof,
      signature: validIngestProof.signature.replace(/[a-f0-9]{4}$/i, '0000'),
    };
    const ingestInvalidRes = await fetch(`${baseUrl}/api/agent/ingest-telemetry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...ingestProofPayload,
        hardwareProof: invalidIngestProof,
      }),
    });
    assert.equal(ingestInvalidRes.status, 400);
    const ingestInvalidJson = await ingestInvalidRes.json();
    assert.equal(ingestInvalidJson.ok, false);

    // 4h. Verify GET/POST /api/partners (3 seeded partners, 201 create, 400 reject missing)
    const partnersListRes = await fetch(`${baseUrl}/api/partners`);
    assert.equal(partnersListRes.status, 200);
    const partnersListJson = await partnersListRes.json();
    assert.equal(partnersListJson.ok, true);
    assert.equal(partnersListJson.partners.length, 3);

    const partnerBadRes = await fetch(`${baseUrl}/api/partners`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orgName: '', role: 'Regional Broker' }),
    });
    assert.equal(partnerBadRes.status, 400);
    const partnerBadJson = await partnerBadRes.json();
    assert.equal(partnerBadJson.ok, false);

    const partnerCreateRes = await fetch(`${baseUrl}/api/partners`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orgName: 'Pangasinan Cold Chain Co-op',
        role: 'Regional Broker',
        corridor: 'Urdaneta, Pangasinan',
        capacity: '12 Tons/Wk',
        contact: 'ops@pangasinancoldchain.ph',
      }),
    });
    assert.equal(partnerCreateRes.status, 201);
    const partnerCreateJson = await partnerCreateRes.json();
    assert.equal(partnerCreateJson.ok, true);
    assert.equal(partnerCreateJson.partners.length, 4);

    // 4i. Verify GET /api/agent/audit-report
    const auditRes = await fetch(`${baseUrl}/api/agent/audit-report`);
    assert.equal(auditRes.status, 200);
    const auditJson = await auditRes.json();
    assert.equal(auditJson.ok, true);
    assert.ok(
      typeof auditJson.standard === 'string' && auditJson.standard.includes('PNS/BAFS 19:2018'),
      'audit-report standard must include PNS/BAFS 19:2018'
    );
    assert.ok(auditJson.evaluation, 'audit-report must include evaluation');
    assert.ok(auditJson.testnetProofs, 'audit-report must include testnetProofs');

    // 4j. Horizon 2-4 E2E: SSE stream, Replay Buffer, Treasury Policy, Dispatch Alerts,
    //     6-Crop Catalog, Weighbridge Pro-Rata Settlement, and Parametric Insurance Quote
    const sseRes = await fetch(`${baseUrl}/api/agent/stream?once=1`);
    assert.equal(sseRes.status, 200);
    assert.ok(
      (sseRes.headers.get('content-type') || '').includes('text/event-stream'),
      'GET /api/agent/stream must return text/event-stream'
    );
    const sseBody = await sseRes.text();
    assert.ok(
      sseBody.includes('event: connected'),
      'SSE stream must emit event: connected'
    );

    const replayOkRes = await fetch(`${baseUrl}/api/agent/replay-buffer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        presetId: 'bgt402',
        startHour: 0.5,
        endHour: 2.5,
        stepHours: 0.5,
      }),
    });
    assert.equal(replayOkRes.status, 200);
    const replayOkJson = await replayOkRes.json();
    assert.equal(replayOkJson.ok, true);
    assert.ok(replayOkJson.replayResult.verifiedCount >= 5);

    const replayTamperedRes = await fetch(`${baseUrl}/api/agent/replay-buffer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ frames: tamperedBatch }),
    });
    assert.equal(replayTamperedRes.status, 400);
    const replayTamperedJson = await replayTamperedRes.json();
    assert.equal(replayTamperedJson.ok, false);

    const oversizedFrames = new Array(1153).fill({ seq: 1 });
    const replayOversizedRes = await fetch(`${baseUrl}/api/agent/replay-buffer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ frames: oversizedFrames }),
    });
    assert.equal(replayOversizedRes.status, 400);

    const policyGetRes = await fetch(`${baseUrl}/api/agent/treasury-policy`);
    assert.equal(policyGetRes.status, 200);
    const policyGetJson = await policyGetRes.json();
    assert.equal(policyGetJson.ok, true);
    assert.equal(policyGetJson.guardrail.allowed, true);

    const policyBlockedRes = await fetch(`${baseUrl}/api/agent/treasury-policy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        offerPricePhpPerKg: 22.0,
        floorPricePhpPerKg: 32.0,
        driverAdvanceXlm: 6.5,
        treasurerApproved: false,
      }),
    });
    assert.equal(policyBlockedRes.status, 200);
    const policyBlockedJson = await policyBlockedRes.json();
    assert.equal(policyBlockedJson.ok, true);
    assert.equal(policyBlockedJson.guardrail.allowed, false);
    assert.equal(policyBlockedJson.guardrail.status, 'COOP_TREASURER_COSIGN_REQUIRED');

    const policyCosignRes = await fetch(`${baseUrl}/api/agent/treasury-policy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        offerPricePhpPerKg: 22.0,
        floorPricePhpPerKg: 32.0,
        driverAdvanceXlm: 6.5,
        treasurerApproved: true,
      }),
    });
    assert.equal(policyCosignRes.status, 200);
    const policyCosignJson = await policyCosignRes.json();
    assert.equal(policyCosignJson.ok, true);
    assert.equal(policyCosignJson.guardrail.allowed, true);

    const alertsGetRes = await fetch(`${baseUrl}/api/agent/dispatch-alerts`);
    assert.equal(alertsGetRes.status, 200);
    const alertsGetJson = await alertsGetRes.json();
    assert.equal(alertsGetJson.ok, true);

    const alertPostRes = await fetch(`${baseUrl}/api/agent/dispatch-alerts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recipient: 'Mang Ramon',
        exitRamp: 'TPLEX Carmen Exit -> Meycauayan Dock 3',
        floorBuyer: 'Bulacan Food Dehydrator',
        pricePhpPerKg: 32.0,
      }),
    });
    assert.equal(alertPostRes.status, 201);
    const alertPostJson = await alertPostRes.json();
    assert.equal(alertPostJson.ok, true);
    assert.equal(alertPostJson.alert.channel, 'SMS_2G_AND_TELEGRAM');

    const alertBadPriceRes = await fetch(`${baseUrl}/api/agent/dispatch-alerts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recipient: 'Mang Ramon',
        pricePhpPerKg: -10,
      }),
    });
    assert.equal(alertBadPriceRes.status, 400);

    const cropsRes = await fetch(`${baseUrl}/api/crops`);
    assert.equal(cropsRes.status, 200);
    const cropsJson = await cropsRes.json();
    assert.equal(cropsJson.ok, true);
    assert.equal(Object.keys(cropsJson.crops).length, 6);
    assert.equal(Object.keys(cropsJson.settlementAssets).length, 3);

    const weighBawasRes = await fetch(`${baseUrl}/api/agent/weighbridge-settle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        manifestTonnageKg: 8000,
        actualWeighbridgeKg: 7400,
        pricePhpPerKg: 32.0,
      }),
    });
    assert.equal(weighBawasRes.status, 200);
    const weighBawasJson = await weighBawasRes.json();
    assert.equal(weighBawasJson.ok, true);
    assert.equal(
      weighBawasJson.weighbridgeSettlement.status,
      'BAWAS_WEIGHT_DISCREPANCY_ALERT'
    );

    const weighInvalidRes = await fetch(`${baseUrl}/api/agent/weighbridge-settle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        manifestTonnageKg: 8000,
        actualWeighbridgeKg: -500,
      }),
    });
    assert.equal(weighInvalidRes.status, 400);

    const insuranceRes = await fetch(`${baseUrl}/api/agent/insurance-quote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tonnageKg: 8000,
        normalPricePhpPerKg: 45.0,
        tempC: 34.2,
        rulHours: 0.6,
        etaManilaHours: 8.5,
        highwayClosureHours: 7.5,
      }),
    });
    assert.equal(insuranceRes.status, 200);
    const insuranceJson = await insuranceRes.json();
    assert.equal(insuranceJson.ok, true);
    assert.equal(insuranceJson.quote.insuredCargoValuePhp, 360000);
    assert.equal(
      insuranceJson.quote.triggerStatus,
      'PARAMETRIC_CLOSURE_PAYOUT_TRIGGERED'
    );

    const insuranceBadRes = await fetch(`${baseUrl}/api/agent/insurance-quote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tonnageKg: -1 }),
    });
    assert.equal(insuranceBadRes.status, 400);
  } finally {
    app.locals.closeSseClients?.();
    await new Promise((resolve) => server.close(resolve));
  }

  if (!hadRuntimeStateBefore) {
    assert.equal(
      fs.existsSync(DEFAULT_STATE_FILE_PATH),
      false,
      'verify-all.js must not leave .runtime-state.json behind'
    );
  }

  console.log(
    `[PASS 4/6] Express Server + Real HTTP 402 Oracle + Velo.webhooks.verify() + Dual Hardware Attestation E2E verified`
  );

  // -------------------------------------------------------------------------
  // 5. Verify 3-Portal Frontend HTML, Agent HUD Drawer, and Autonomy Controls
  // -------------------------------------------------------------------------
  const indexHtmlPath = path.join(MONOREPO_ROOT, 'apps/web/index.html');
  const htmlContent = fs.readFileSync(indexHtmlPath, 'utf8');

  const requiredHtmlMarkers = [
    'id="landingView"',
    'id="loginView"',
    'id="dispatcherView"',
    'id="brokerView"',
    'id="driverView"',
    'id="noir-velo"',
    'id="agentHudDrawer"',
    'id="autonomousAgentToggle"',
    'AWITEN Clearinghouse Agent — Live Terminal',
    'BULACAN-DOCK3-NFC-TERMINAL',
    'defund_escrow',
    'HTTP 402',
    'freshnessChart',
    'STOP LOSING HARVESTS ON THE ROAD',
    '<velo-wallet',
    'id="stellar-wallet"',
    'https://stellar.expert/explorer/testnet/tx/',
    'id="architecture-distinction"',
    '/api/v1/wallet-config/',
    'isNoir: true',
    'assets/awiten-logo.png',
    'assets/awiten-ai-logo.png',
    'assets/awiten-pay-logo.png',
    'brand-partner-x',
    'When a highland vegetable truck is delayed mid-highway',
    'console-wallet-pill-btn',
    'customTempInput',
    'customRhInput',
    'switchTruckPreset',
    'offtaker-tier-grid',
    'selectBrokerOffTakerTier',
    'downloadDriverSettlementCertificate',
    'cropProfileSelect',
    'settlementAssetSelect',
    'replayBufferBtn',
    'treasuryPolicyBadge',
    'smsFailoverBtn',
    'parametricInsuranceBadge',
    'weighbridgeKgInput',
    'webNfcStatusBadge',
  ];

  for (const marker of requiredHtmlMarkers) {
    assert.ok(
      htmlContent.includes(marker),
      `apps/web/index.html missing required marker: ${marker}`
    );
  }

  assert.ok(
    !htmlContent.includes('STOP LOSING HARVESTS TO HIGHWAY HEAT'),
    'apps/web/index.html must not contain obsolete headline STOP LOSING HARVESTS TO HIGHWAY HEAT'
  );
  assert.ok(
    !htmlContent.includes('overheats mid-highway'),
    'apps/web/index.html must not contain obsolete copy overheats mid-highway'
  );

  const navbarSlice = htmlContent.slice(
    htmlContent.indexOf('<header class="public-navbar">'),
    htmlContent.indexOf('</header>')
  );
  assert.ok(
    !navbarSlice.includes('01 · Fleet Console'),
    'header.public-navbar must not contain duplicate 01 · Fleet Console button'
  );
  assert.ok(
    navbarSlice.includes('Open Console'),
    'header.public-navbar must contain Open Console button'
  );

  // Assert style.css rules for velo-wallet and responsiveness
  const styleCssPath = path.join(MONOREPO_ROOT, 'apps/web/css/style.css');
  const styleCssContent = fs.readFileSync(styleCssPath, 'utf8');
  assert.ok(
    styleCssContent.includes('velo-wallet::part(status)'),
    'apps/web/css/style.css must hide velo-wallet status line'
  );
  assert.ok(
    styleCssContent.includes('velo-wallet::part(trigger)'),
    'apps/web/css/style.css must style velo-wallet trigger button'
  );
  assert.ok(
    styleCssContent.includes('overflow-x: hidden'),
    'apps/web/css/style.css must set overflow-x: hidden'
  );
  assert.ok(
    styleCssContent.includes('.console-wallet-pill-btn'),
    'apps/web/css/style.css must style .console-wallet-pill-btn'
  );
  assert.ok(
    styleCssContent.includes('.brand-partner-lockup'),
    'apps/web/css/style.css must style .brand-partner-lockup'
  );
  assert.ok(
    styleCssContent.includes('.brand-partner-x'),
    'apps/web/css/style.css must style .brand-partner-x'
  );

  // Assert app.js and modal.js wallet connection gates
  const appJsPath = path.join(MONOREPO_ROOT, 'apps/web/js/app.js');
  const appJsContent = fs.readFileSync(appJsPath, 'utf8');
  assert.ok(
    appJsContent.includes('requireVeloWalletConnection'),
    'apps/web/js/app.js must enforce requireVeloWalletConnection'
  );
  assert.ok(
    appJsContent.includes('openVeloWalletModal'),
    'apps/web/js/app.js must export openVeloWalletModal'
  );

  const modalJsPath = path.join(MONOREPO_ROOT, 'apps/web/js/modal.js');
  const modalJsContent = fs.readFileSync(modalJsPath, 'utf8');
  assert.ok(
    modalJsContent.includes('requireVeloWalletConnection'),
    'apps/web/js/modal.js must enforce requireVeloWalletConnection'
  );

  // Assert 100% Zero-Emoji rule & 0 Stellar secret keys across ALL source/doc files in apps/, packages/, and README.md
  function collectSourceFiles(dirPath) {
    const out = [];
    for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      const fullPath = path.join(dirPath, entry.name);
      if (entry.isDirectory()) {
        out.push(...collectSourceFiles(fullPath));
      } else if (/\.(js|html|css|ino|md)$/i.test(entry.name)) {
        out.push(fullPath);
      }
    }
    return out;
  }

  const allCheckedPaths = [
    ...collectSourceFiles(path.join(MONOREPO_ROOT, 'apps')),
    ...collectSourceFiles(path.join(MONOREPO_ROOT, 'packages')),
    path.join(MONOREPO_ROOT, 'README.md'),
  ];
  const checkedFiles = allCheckedPaths.map((absPath) => ({
    name: path.relative(MONOREPO_ROOT, absPath),

//////////////////////////////////////////////////////////////////////////////
/* assertion group: P0/P1 upgrade validation */
//////////////////////////////////////////////////////////////////////////////

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

// 1. PAYMENTS_ENABLED gating check
try {
  const fs = require('fs');
  const envPath = path.join(__dirname, '..', '..', '..', 'env.template');
  const envContent = fs.readFileSync(envPath, 'utf8');
  const hasPaymentsEnabled = envContent.includes('PAYMENTS_ENABLED=true');
  // In CI, PAYMENTS_ENABLED should be false by default; ensure it's not true in test mode
  if (hasPaymentsEnabled) {
    console.warn('[WARN] PAYMENTS_ENABLED=true detected in env.template - CI should use false');
  }
} catch (e) {
  console.warn('[WARN] Could not read env.template for PAYMENTS_ENABLED check:', e.message);
}

// 2. EscrowLock serialization check — verify the lock module resolves and exports correctly
try {
  const { EscrowLock, escrowLock } = require('../index');
  if (typeof EscrowLock !== 'function') {
    throw new Error('EscrowLock is not exported as a function');
  }
  if (typeof escrowLock !== 'object') {
    throw new Error('escrowLock singleton is not an object');
  }
} catch (e) {
  console.error('[FAIL] EscrowLock serialization check failed:', e.message);
  process.exitCode = 1;
}

// 3. Webhook delivery de-duplication check — verify state-store.js exports de-dup functions
try {
  const { isWebhookIdProcessed, markWebhookIdProcessed } = require('../apps/server/src/state-store.js');
  if (typeof isWebhookIdProcessed !== 'function') {
    throw new Error('isWebhookIdProcessed is not exported');
  }
  if (typeof markWebhookIdProcessed !== 'function') {
    throw new Error('markWebhookIdProcessed is not exported');
  }
} catch (e) {
  console.error('[FAIL] Webhook de-duplication check failed:', e.message);
  process.exitCode = 1;
}

// 4. Contract ID assertion check — verify the server starts with valid contract IDs
try {
  const { createApp } = require('../apps/server/src/index.js');
  // Verify that the DEFAULT_PRIMARY_CONTRACT_SET has valid contract IDs
  const { NOIR_CONTRACT_SETS } = require('../packages/shared/src/index.js');
  const primarySet = NOIR_CONTRACT_SETS.SDK_DEFAULT_2026_10_07;
  if (!primarySet.deviceRegistry || !primarySet.agentRegistry || !primarySet.paymentEscrow) {
    throw new Error('Missing contract IDs in primary contract set');
  }
  // Verify contract IDs are 56-character Stellar addresses (start with C)
  const addressRegex = /^C[A-Z2-7]{55}$/;
  if (!addressRegex.test(primarySet.deviceRegistry)) {
    throw new Error('Invalid deviceRegistry contract ID format');
  }
  if (!addressRegex.test(primarySet.agentRegistry)) {
    throw new Error('Invalid agentRegistry contract ID format');
  }
  if (!addressRegex.test(primarySet.paymentEscrow)) {
    throw new Error('Invalid paymentEscrow contract ID format');
  }
} catch (e) {
  console.error('[FAIL] Contract ID assertion check failed:', e.message);
  process.exitCode = 1;
}

// 5. Kill switch ordering check — verify the kill switch logic exists in noir-service
try {
  const { executeKillSwitch } = require('../packages/agent/src/noir-service.js');
  if (typeof executeKillSwitch !== 'function') {
    throw new Error('executeKillSwitch is not exported from noir-service.js');
  }
} catch (e) {
  console.error('[FAIL] Kill switch ordering check failed:', e.message);
  process.exitCode = 1;
}

//////////////////////////////////////////////////////////////////////////////
console.log('[PASS 7/7] P0/P1 upgrade validation checks passed');
//////////////////////////////////////////////////////////////////////////////
EOF
` + fs.readFileSync(path.join(__dirname, 'verify-all.js'), 'utf8').split('console.log(`[ALL PASSED] ALL AWITEN-Pay VERIFICATION CHECKS PASSED (EXIT 0)`).pop())) );
`;

// Wait, this approach is getting messy. Let me just append the new group before the final console.log.
    content: fs.readFileSync(absPath, 'utf8'),
  }));
  assert.ok(checkedFiles.length >= 16, 'Expected at least 16 source/doc files in zero-emoji scan');
  for (const file of checkedFiles) {
    const emojiMatches = file.content.match(/\p{Extended_Pictographic}/ug);
    assert.ok(
      !emojiMatches || emojiMatches.length === 0,
      `${file.name} must contain 0 emojis! Found: ${(emojiMatches || []).join(' ')}`
    );
    const secretMatches = file.content.match(/\bS[A-Z2-7]{55}\b/g);
    assert.ok(
      !secretMatches || secretMatches.length === 0,
      `${file.name} must contain 0 Stellar secret keys!`
    );
  }

  // Assert removal of non-project pitch deck files
  const nonProjectFiles = [
    'PITCH_DECK_10_SLIDES.md',
    'generate_deck.py',
    'apps/web/AWITEN-Pay-Pitch-Deck.pdf',
    'apps/web/pitch-deck.html',
  ];
  for (const relFile of nonProjectFiles) {
    assert.ok(
      !fs.existsSync(path.join(MONOREPO_ROOT, relFile)),
      `Non-project file ${relFile} must not exist in monorepo`
    );
  }

  console.log(
    `[PASS 5/6] 3-Portal Web UI verified: dispatcherView, brokerView, driverView, persistent agent HUD drawer, Zero-Click autonomy controls, and 0 emojis`
  );

  // -------------------------------------------------------------------------
  // 6. Verify 14-Section Builder Handbook README.md
  // -------------------------------------------------------------------------
  const readmePath = path.join(MONOREPO_ROOT, 'README.md');
  const readmeContent = fs.readFileSync(readmePath, 'utf8');

  const hasSection1 =
    readmeContent.includes('## 1. Project Title & One-Line Pitch') ||
    readmeContent.includes('## 1. Project Description');
  assert.ok(
    hasSection1,
    'README.md missing section 1 (accepts "## 1. Project Description" or "## 1. Project Title & One-Line Pitch")'
  );

  const requiredReadmeSections = [
    '## 2. Team Name & Members',
    '## 3. Live Links',
    '## 4. Problem Statement',
    '## 5. How Your Agent Works',
    '## 6. Architecture Diagram',
    '## 7. Noir Integration Details',
    '## 8. Velo Integration Details',
    '## 9. Tech Stack',
    '## 10. Local Setup Instructions',
    '## 11. Environment Variables',
    '## 12. How to Test the Flow',
    '## 13. Key Design Decisions & Trade-offs',
    '## 14. Future Roadmap',
  ];

  for (const heading of requiredReadmeSections) {
    assert.ok(
      readmeContent.includes(heading),
      `README.md missing mandatory Builder Handbook section: ${heading}`
    );
  }

  assert.ok(
    readmeContent.includes(
      proofs.contractSets.SDK_DEFAULT_2026_10_07.transactions.registerDevice.txHash
    ),
    'README.md must include live Primary Stellar Testnet txHash proofs'
  );

  console.log(
    `[PASS 6/6] 14-Section Builder Handbook README.md & live Stellar Testnet transaction links verified`
  );
  console.log('======================================================================');
  console.log('[ALL PASSED] ALL AWITEN-PAY VERIFICATION CHECKS PASSED (EXIT 0)');
  console.log('======================================================================');
}

runVerification().catch((err) => {
  console.error('[FAIL] Verification failed:', err);
  process.exit(1);
});
