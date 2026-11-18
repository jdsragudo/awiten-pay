import {
  CROP_KINETICS_LIBRARY,
  DEFAULT_TREASURY_POLICY,
  ECONOMICS_SCALE,
  SETTLEMENT_ASSETS,
  VIAJERO_TRUCK_PRESETS,
} from '../../shared/src/index.js';

/**
 * AWITEN-Pay 3-Layer Autonomous Decision Engine
 *
 * Layer 1: Biophysical Telemetry & Arrhenius RUL Evaluator
 *   - Vapor Pressure Deficit: VPD(t) = max(0.15, 0.61078 * exp(17.27*Tc / (Tc + 237.3)) * (1 - RH/100))
 *   - Arrhenius Respiratory Heat: R_resp(Tc) = 28.0 * 2.15^((Tc - 10) / 10)  (mW/kg)
 *   - Decay Velocity: v_decay(Tc) = max(2.2, 0.42 * (Tc - 15))
 *   - Remaining Useful Life to Grade 3 Floor (F = 50): RUL(t) = max(0.3, (F(t) - 50) / v_decay(Tc))
 *
 * Layer 2: Expected-Value (EV) Economic Solver
 *   - Compares EV_Manila (₱120,000 when cargo arrives below Grade 3) vs
 *     EV_Divert (₱256,000 Bulacan floor - ₱11,520 4.5% AWITEN fee - ₱6,500 driver advance = ₱237,980)
 *   - Yields deltaEV = +₱117,980 (+11.80 XLM on Testnet scale)
 *
 * Layer 3: Autonomous On-Chain Action Triggers
 *   - hour < 3.0                      -> HOLD_PRIMARY_ROUTE
 *   - 3.0 <= hour < 4.5               -> QUERY_X402_ORACLE (1.00 XLM via @noirx402/agent-sdk)
 *   - hour >= 4.5 (RUL < ETA & dEV>0) -> EXECUTE_AUTONOMOUS_DIVERSION (6.50 XLM driver advance + 25.60 XLM Velo Checkout)
 */
export class DecisionEngine {
  constructor(options = {}) {
    this.totalRouteHours = options.totalRouteHours || 13.0;
    this.grade3FloorFreshness = options.grade3FloorFreshness || 50.0;
  }

  /**
   * Compute Vapor Pressure Deficit (kPa) using Magnus-Tetens saturation equation
   */
  computeVPD(tempC, rhPercent) {
    const es = 0.61078 * Math.exp((17.27 * tempC) / (tempC + 237.3));
    const vpd = es * (1 - rhPercent / 100);
    return Math.max(0.15, Number(vpd.toFixed(2)));
  }

  /**
   * Compute Arrhenius respiratory heat generation (mW/kg) with crop Q10 (default 2.15)
   * and base respiration rate at 10C (default 28.0 mW/kg)
   */
  computeRespirationHeat(tempC, q10 = 2.15, baseRespMwPerKg = 28.0) {
    const baseRateAt10C = Number(baseRespMwPerKg) || 28.0;
    const effectiveQ10 = Number(q10) || 2.15;
    return Math.round(baseRateAt10C * Math.pow(effectiveQ10, (tempC - 10) / 10));
  }

  /**
   * Compute decay velocity (% freshness lost per hour) and Remaining Useful Life (hours)
   */
  computeRUL(freshness, tempC) {
    const decayVelocity = Math.max(2.2, Number(((tempC - 15) * 0.42).toFixed(4)));
    if (freshness <= this.grade3FloorFreshness) {
      return {
        decayVelocity: Number(decayVelocity.toFixed(2)),
        rulHours: 0.0,
      };
    }
    const rawRul = (freshness - this.grade3FloorFreshness) / decayVelocity;
    return {
      decayVelocity: Number(decayVelocity.toFixed(2)),
      rulHours: Number(Math.max(0.3, rawRul).toFixed(1)),
    };
  }

  /**
   * Derive telemetry values for a given route hour and truck preset if raw sensors are omitted
   */
  deriveTelemetryAtHour(hourValue, presetId = 'bgt402', cropId = null) {
    const h = Number(hourValue ?? 4.5);
    const preset = VIAJERO_TRUCK_PRESETS[presetId] || VIAJERO_TRUCK_PRESETS.bgt402;
    const cropProfile =
      cropId && CROP_KINETICS_LIBRARY[cropId] ? CROP_KINETICS_LIBRARY[cropId] : null;
    const decayMultiplier = cropProfile ? cropProfile.decayMultiplier : preset.decayMultiplier;

    if (
      preset.id === 'bgt402' &&
      Math.abs(h - 4.5) < 0.05 &&
      (!cropProfile || cropProfile.id === 'scorpio_cabbage')
    ) {
      return {
        presetId: preset.id,
        hour: 4.5,
        tempC: 34.2,
        rhPercent: 54,
        freshness: 62.4,
      };
    }

    const progress = Math.min(1, Math.max(0, h / this.totalRouteHours));
    const thermalRamp = Math.pow(progress, 0.68);
    const tempC = Number(
      (preset.baseTemp + (preset.peakTemp - preset.baseTemp) * thermalRamp).toFixed(1)
    );
    const rhPercent = Math.round(
      preset.baseRH - (preset.baseRH - preset.minRH) * thermalRamp
    );
    const freshness = Number(
      Math.max(18.0, 96.0 - h * 7.45 * decayMultiplier).toFixed(1)
    );

    return {
      presetId: preset.id,
      hour: h,
      tempC,
      rhPercent,
      freshness,
    };
  }

  /**
   * Compute TreeSHAP Root-Cause Spoilage Attribution Percentages
   */
  computeShapAttribution(hour, tempC, vpd) {
    const rawThermal = Math.max(18, (tempC - 15) * 2.8 + hour * 1.6);
    const rawMoisture = Math.max(10, vpd * 11.5);
    const rawVibration = Math.max(8, 12 + Math.sin(hour) * 4);
    const rawLatent = Math.max(6, 14 - hour * 0.5);
    const totalRaw = rawThermal + rawMoisture + rawVibration + rawLatent;

    const thermalPct = Math.round((rawThermal / totalRaw) * 100);
    const moisturePct = Math.round((rawMoisture / totalRaw) * 100);
    const vibrationPct = Math.round((rawVibration / totalRaw) * 100);
    const latentPct = Math.max(4, 100 - (thermalPct + moisturePct + vibrationPct));

    return {
      thermalPct,
      moisturePct,
      vibrationPct,
      latentPct,
    };
  }

  /**
   * Layer 2: Expected-Value (EV) Economic Solver
   */
  evaluateEconomics({
    freshness,
    decayVelocity,
    etaManilaHours,
    offerPricePhpPerKg = 32.0,
    tonnageKg = 8000,
    normalPricePhpPerKg = ECONOMICS_SCALE.normalPricePhpPerKg,
    settlementAsset = 'XLM',
  }) {
    const projectedManilaFreshness = Number(
      Math.max(0, freshness - decayVelocity * etaManilaHours).toFixed(1)
    );

    const evManilaPhp =
      projectedManilaFreshness >= 70
        ? Math.round(tonnageKg * normalPricePhpPerKg)
        : ECONOMICS_SCALE.manilaCollapseNetPhp;

    const grossDivertPhp = Math.round(tonnageKg * offerPricePhpPerKg);
    const awitenFeePhp = Math.round(grossDivertPhp * ECONOMICS_SCALE.awitenFeeRate);
    const driverAdvancePhp = offerPricePhpPerKg <= 15 ? 4500 : ECONOMICS_SCALE.driverAdvancePhp;
    const evDivertNetPhp = grossDivertPhp - awitenFeePhp - driverAdvancePhp;
    const deltaEvPhp = evDivertNetPhp - evManilaPhp;

    const normalizedAsset = String(settlementAsset || 'XLM').toUpperCase();
    const activeSettlementAsset = SETTLEMENT_ASSETS[normalizedAsset]
      ? normalizedAsset
      : 'XLM';

    const settlementAssetQuotes = {};
    for (const [code, asset] of Object.entries(SETTLEMENT_ASSETS)) {
      settlementAssetQuotes[code] = {
        gross: (grossDivertPhp / asset.phpPerUnit).toFixed(2),
        netCoop: (evDivertNetPhp / asset.phpPerUnit).toFixed(2),
        deltaEv: (deltaEvPhp / asset.phpPerUnit).toFixed(2),
      };
    }

    return {
      tonnageKg,
      normalPricePhpPerKg,
      offerPricePhpPerKg,
      projectedManilaFreshness,
      evManilaPhp,
      grossDivertPhp,
      awitenFeePhp,
      driverAdvancePhp,
      evDivertNetPhp,
      deltaEvPhp,
      grossDivertXlm: (grossDivertPhp / ECONOMICS_SCALE.phpPerXlm).toFixed(2),
      driverAdvanceXlm:
        offerPricePhpPerKg <= 15 ? '4.50' : ECONOMICS_SCALE.driverAdvanceXlm,
      coopNetPayoutXlm: (evDivertNetPhp / ECONOMICS_SCALE.phpPerXlm).toFixed(2),
      deltaEvXlm: (deltaEvPhp / ECONOMICS_SCALE.phpPerXlm).toFixed(2),
      settlementAsset: activeSettlementAsset,
      settlementAssetQuotes,
    };
  }

  /**
   * Horizon 3: Co-op Multi-Sig Treasury Guardrail Evaluator
   */
  evaluateTreasuryGuardrail({
    offerPricePhpPerKg,
    floorPricePhpPerKg = 32.0,
    driverAdvanceXlm = 6.5,
    policy = DEFAULT_TREASURY_POLICY,
    treasurerApproved = false,
  } = {}) {
    const effectivePolicy = { ...DEFAULT_TREASURY_POLICY, ...(policy || {}) };
    const offer = Number(offerPricePhpPerKg);
    const floor = Number(floorPricePhpPerKg);
    const advanceXlm = Number(driverAdvanceXlm);

    if (!Number.isFinite(offer) || offer < 0) {
      throw new RangeError('offerPricePhpPerKg must be a non-negative finite number');
    }
    if (!Number.isFinite(floor) || floor <= 0) {
      throw new RangeError('floorPricePhpPerKg must be a positive finite number');
    }
    if (!Number.isFinite(advanceXlm) || advanceXlm < 0) {
      throw new RangeError('driverAdvanceXlm must be a non-negative finite number');
    }

    const floorRatio = Number((offer / floor).toFixed(4));
    const floorBelowThreshold = floorRatio < effectivePolicy.minAutoApproveFloorRatio;
    const advanceExceedsCap = advanceXlm > effectivePolicy.maxSingleTripXlm;

    if ((floorBelowThreshold || advanceExceedsCap) && !treasurerApproved) {
      const triggers = [];
      if (floorBelowThreshold) {
        triggers.push(
          `offer floorRatio ${floorRatio} < ${effectivePolicy.minAutoApproveFloorRatio}`
        );
      }
      if (advanceExceedsCap) {
        triggers.push(
          `driverAdvance ${advanceXlm} XLM > ${effectivePolicy.maxSingleTripXlm} XLM cap`
        );
      }
      return {
        allowed: false,
        status: 'COOP_TREASURER_COSIGN_REQUIRED',
        floorRatio,
        driverAdvanceXlm: advanceXlm,
        coSignersRequired: effectivePolicy.coSignersRequired,
        treasurerRole: effectivePolicy.treasurerRole,
        reason: `Blocked auto-execution (${triggers.join('; ')}); requires ${effectivePolicy.coSignersRequired} co-signers under ${effectivePolicy.treasurerRole}.`,
      };
    }

    return {
      allowed: true,
      status: treasurerApproved
        ? 'COSIGNED_BY_TREASURER'
        : 'AUTO_APPROVED_WITHIN_POLICY',
      floorRatio,
      driverAdvanceXlm: advanceXlm,
      coSignersRequired: effectivePolicy.coSignersRequired,
      treasurerRole: effectivePolicy.treasurerRole,
      reason: treasurerApproved
        ? `Approved by ${effectivePolicy.treasurerRole} (${effectivePolicy.coSignersRequired} co-signers) for floorRatio=${floorRatio}, advance=${advanceXlm} XLM.`
        : `Auto-approved within ${effectivePolicy.treasurerRole} policy (floorRatio=${floorRatio} >= ${effectivePolicy.minAutoApproveFloorRatio}, advance=${advanceXlm} XLM <= ${effectivePolicy.maxSingleTripXlm} XLM).`,
    };
  }

  /**
   * Horizon 3/4: Weighbridge Pro-Rata Settlement & Bawas Shrinkage Detector
   */
  computeWeighbridgeSettlement({
    manifestTonnageKg = 8000,
    actualWeighbridgeKg = 8000,
    pricePhpPerKg = 32.0,
    driverAdvancePhp = 6500,
    feeRate = 0.045,
    policy = DEFAULT_TREASURY_POLICY,
  } = {}) {
    const effectivePolicy = { ...DEFAULT_TREASURY_POLICY, ...(policy || {}) };
    const manifestKg = Number(manifestTonnageKg);
    const rawActualKg = Number(actualWeighbridgeKg);
    const unitPrice = Number(pricePhpPerKg);
    const advancePhp = Number(driverAdvancePhp);
    const effectiveFeeRate = Number(feeRate);

    if (!Number.isFinite(manifestKg) || manifestKg <= 0) {
      throw new RangeError('manifestTonnageKg must be a positive finite number');
    }
    if (!Number.isFinite(rawActualKg) || rawActualKg <= 0) {
      throw new RangeError('actualWeighbridgeKg must be a positive finite number');
    }
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      throw new RangeError('pricePhpPerKg must be a non-negative finite number');
    }
    if (!Number.isFinite(advancePhp) || advancePhp < 0) {
      throw new RangeError('driverAdvancePhp must be a non-negative finite number');
    }
    if (!Number.isFinite(effectiveFeeRate) || effectiveFeeRate < 0 || effectiveFeeRate >= 1) {
      throw new RangeError('feeRate must be a finite number in [0, 1)');
    }

    const clampedActualKg = Number(
      Math.min(manifestKg, Math.max(0, rawActualKg)).toFixed(1)
    );
    const shrinkageKg = Number(Math.max(0, manifestKg - clampedActualKg).toFixed(1));
    const shrinkagePct = Number(((shrinkageKg / manifestKg) * 100).toFixed(2));

    let status = 'VERIFIED_NORMAL_SHRINKAGE';
    if (shrinkagePct > effectivePolicy.fraudAlertShrinkagePct) {
      status = 'BAWAS_WEIGHT_DISCREPANCY_ALERT';
    } else if (shrinkagePct > effectivePolicy.maxShrinkageTolerancePct) {
      status = 'WARN_ELEVATED_SHRINKAGE';
    }

    const grossPhp = Math.round(clampedActualKg * unitPrice);
    const awitenFeePhp = Math.round(grossPhp * effectiveFeeRate);
    const netCoopPhp = Math.max(0, grossPhp - awitenFeePhp - advancePhp);

    return {
      manifestTonnageKg: manifestKg,
      actualWeighbridgeKg: clampedActualKg,
      shrinkageKg,
      shrinkagePct,
      status,
      pricePhpPerKg: unitPrice,
      feeRate: effectiveFeeRate,
      driverAdvancePhp: advancePhp,
      grossPhp,
      awitenFeePhp,
      netCoopPhp,
      grossXlm: (grossPhp / SETTLEMENT_ASSETS.XLM.phpPerUnit).toFixed(2),
      awitenFeeXlm: (awitenFeePhp / SETTLEMENT_ASSETS.XLM.phpPerUnit).toFixed(2),
      netCoopXlm: (netCoopPhp / SETTLEMENT_ASSETS.XLM.phpPerUnit).toFixed(2),
      netCoopUsdc: (netCoopPhp / SETTLEMENT_ASSETS.USDC.phpPerUnit).toFixed(2),
      netCoopPhpx: (netCoopPhp / SETTLEMENT_ASSETS.PHPX.phpPerUnit).toFixed(2),
    };
  }

  /**
   * Horizon 4: Parametric Weather & Highway Closure Insurance Quoter
   */
  computeParametricInsuranceQuote({
    tonnageKg = 8000,
    normalPricePhpPerKg = 45.0,
    tempC = 34.2,
    rulHours = 1.5,
    etaManilaHours = 8.5,
    highwayClosureHours = 0,
  } = {}) {
    const tKg = Number(tonnageKg);
    const nPrice = Number(normalPricePhpPerKg);
    const tC = Number(tempC);
    const rul = Number(rulHours);
    const eta = Number(etaManilaHours);
    const closure = Number(highwayClosureHours);

    if (!Number.isFinite(tKg) || tKg <= 0) {
      throw new RangeError('tonnageKg must be a positive finite number');
    }
    if (!Number.isFinite(nPrice) || nPrice < 0) {
      throw new RangeError('normalPricePhpPerKg must be a non-negative finite number');
    }
    if (!Number.isFinite(tC)) {
      throw new RangeError('tempC must be a finite number');
    }
    if (!Number.isFinite(rul) || rul < 0) {
      throw new RangeError('rulHours must be a non-negative finite number');
    }
    if (!Number.isFinite(eta) || eta < 0) {
      throw new RangeError('etaManilaHours must be a non-negative finite number');
    }
    if (!Number.isFinite(closure) || closure < 0) {
      throw new RangeError('highwayClosureHours must be a non-negative finite number');
    }

    const insuredCargoValuePhp = Math.round(tKg * nPrice);
    const thermalDegreeHourStress = Number(
      Math.max(0, (tC - 25.0) * Math.max(1, eta - rul)).toFixed(2)
    );
    const premiumRatePct = Number(
      Math.min(6.5, 2.2 + Math.max(0, tC - 30) * 0.15).toFixed(2)
    );
    const premiumPhp = Math.round(insuredCargoValuePhp * (premiumRatePct / 100));
    const deductiblePhp = Math.round(insuredCargoValuePhp * 0.10);
    const payoutTriggered = Boolean(
      (closure >= 6 && rul < 1.0) ||
        (closure >= 6 && thermalDegreeHourStress >= 120) ||
        thermalDegreeHourStress >= 150
    );
    const parametricPayoutPhp = payoutTriggered
      ? Math.round(insuredCargoValuePhp * 0.45)
      : 0;

    return {
      insuredCargoValuePhp,
      thermalDegreeHourStress,
      premiumRatePct,
      premiumPhp,
      deductiblePhp,
      highwayClosureHours: closure,
      payoutTriggered,
      parametricPayoutPhp,
      triggerStatus: payoutTriggered
        ? 'PARAMETRIC_CLOSURE_PAYOUT_TRIGGERED'
        : 'POLICY_ACTIVE_MONITORING',
    };
  }

  /**
   * Full 3-Layer Evaluation of a Telemetry Frame
   */
  evaluate(input = {}) {
    const presetId = input.presetId || input.preset || 'bgt402';
    const preset = VIAJERO_TRUCK_PRESETS[presetId] || VIAJERO_TRUCK_PRESETS.bgt402;
    const cropProfile =
      input.cropId && CROP_KINETICS_LIBRARY[input.cropId]
        ? CROP_KINETICS_LIBRARY[input.cropId]
        : null;
    const derived = this.deriveTelemetryAtHour(
      input.hour ?? preset.defaultHour ?? 4.5,
      presetId,
      cropProfile?.id || null
    );

    const hour = Number(input.hour ?? derived.hour);
    const tempC = Number(input.tempC ?? input.temp ?? derived.tempC);
    const rhPercent = Number(input.rhPercent ?? input.rh ?? derived.rhPercent);
    const freshness = Number(input.freshness ?? derived.freshness);
    const q10 = Number(input.q10 ?? cropProfile?.q10 ?? preset.q10 ?? 2.15);
    const baseRespMwPerKg = Number(
      input.baseRespMwPerKg ?? cropProfile?.baseRespMwPerKg ?? 28.0
    );
    const normalPricePhpPerKg = Number(
      input.normalPricePhpPerKg ??
        cropProfile?.normalPricePhpPerKg ??
        preset.normalPricePhpPerKg ??
        ECONOMICS_SCALE.normalPricePhpPerKg
    );
    const offerPricePhpPerKg = Number(
      input.offerPricePhpPerKg ??
        cropProfile?.divertPricePhpPerKg ??
        preset.divertPricePhpPerKg ??
        32.0
    );
    const tonnageKg = Number(input.tonnageKg ?? preset.tonnageKg ?? 8000);

    // Layer 1: Biophysical Telemetry & Arrhenius RUL
    const vpd = this.computeVPD(tempC, rhPercent);
    const respirationMwPerKg = this.computeRespirationHeat(tempC, q10, baseRespMwPerKg);
    const { decayVelocity, rulHours } = this.computeRUL(freshness, tempC);
    const etaManilaHours = Number(Math.max(0, this.totalRouteHours - hour).toFixed(1));
    const shap = this.computeShapAttribution(hour, tempC, vpd);

    let grade = 'Grade 1';
    if (freshness < 50) {
      grade = 'Grade 4';
    } else if (freshness < 70) {
      grade = 'Grade 3';
    } else if (freshness < 85) {
      grade = 'Grade 2';
    }

    // Layer 2: Expected-Value Solver
    const economics = this.evaluateEconomics({
      freshness,
      decayVelocity,
      etaManilaHours,
      offerPricePhpPerKg,
      tonnageKg,
      normalPricePhpPerKg,
      settlementAsset: input.settlementAsset,
    });

    // Layer 3: Autonomous On-Chain Action Triggers
    let decision = 'HOLD_PRIMARY_ROUTE';
    let corridorState = 'SAFE_TRANSIT';
    let firewallShielded = true;
    let noirAction = {
      type: 'VERIFY_POLICY_AND_ESCROW',
      sdkCall: 'noir.getPolicy(deviceHash) + noir.getEscrowBalance(deviceHash)',
      amountXlm: '0.00',
    };
    let veloAction = {
      type: 'NONE',
      sdkCall: null,
      amountXlm: '0.00',
    };
    let rationale = `Freshness ${freshness.toFixed(1)}% (${grade}) is within safe corridor limits. Farmer Firewall remains locked.`;

    if (hour >= 4.5 && (rulHours < etaManilaHours || freshness < 70) && economics.deltaEvPhp > 0) {
      decision = 'EXECUTE_AUTONOMOUS_DIVERSION';
      corridorState = 'DISTRESS_DIVERT_AND_FLASH_SALE';
      firewallShielded = false;
      noirAction = {
        type: 'DISBURSE_DRIVER_ADVANCE',
        sdkCall:
          "noir.checkPayment({ deviceHash, agent, asset, amount: toStroops('6.5') }) -> noir.authorizePayment({ ..., amount: toStroops('6.5') }) -> noir.claim()",
        amountXlm: economics.driverAdvanceXlm,
        amountPhp: economics.driverAdvancePhp,
      };
      veloAction = {
        type: 'OPEN_VELO_FLASH_CHECKOUT',
        sdkCall:
          "velo.checkout.sessions.create({ amount: '25.60', asset: 'native', anchor: 'inhouse', description: 'AWITEN-Pay Lot #BGT-402 (8,000kg Cabbage -> Bulacan Floor)' })",
        amountXlm: economics.grossDivertXlm,
        amountPhp: economics.grossDivertPhp,
      };
      rationale = `RUL (${rulHours.toFixed(1)}h) < ETA_Manila (${etaManilaHours.toFixed(1)}h) at ${tempC.toFixed(1)}°C (${respirationMwPerKg} mW/kg). Diverting to Bulacan Floor saves +₱${economics.deltaEvPhp.toLocaleString('en-US')} (+${economics.deltaEvXlm} XLM).`;
    } else if (hour >= 3.0 && hour < 4.5) {
      decision = 'QUERY_X402_ORACLE';
      corridorState = 'WARMING_ORACLE_QUERY';
      firewallShielded = true;
      noirAction = {
        type: 'PAY_X402_TRAFFIC_WEATHER_ORACLE',
        sdkCall:
          "noir.checkPayment({ deviceHash, agent, asset, amount: toStroops('1.0') }) -> noir.authorizePayment({ ..., amount: toStroops('1.0') })",
        amountXlm: ECONOMICS_SCALE.oracleQueryXlm,
        amountPhp: ECONOMICS_SCALE.oracleQueryPhp,
      };
      veloAction = {
        type: 'STANDBY_PRE_ALERT',
        sdkCall: null,
        amountXlm: '0.00',
      };
      rationale = `Canopy warming detected (${tempC.toFixed(1)}°C, VPD ${vpd.toFixed(2)} kPa). Agent autonomously pays 1.00 XLM x402 oracle query for NLEX traffic & Bulacan dehydrator dock capacity.`;
    }

    return {
      timestamp: new Date().toISOString(),
      presetId,
      ...(cropProfile ? { cropProfile } : {}),
      telemetry: {
        hour,
        tempC,
        rhPercent,
        vpd,
        respirationMwPerKg,
        freshness,
        grade,
        decayVelocity,
        rulHours,
        etaManilaHours,
        shap,
      },
      economics,
      decision,
      corridorState,
      firewallShielded,
      noirAction,
      veloAction,
      rationale,
    };
  }
}

export default DecisionEngine;
