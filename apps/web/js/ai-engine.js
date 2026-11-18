// ============================================================================
// AWITEN-Pay (AWITEN.ai) — 3-Layer AI Telemetry & Autonomous Decision Engine UI
// ============================================================================

const CROP_KINETICS_UI = {
    scorpio_cabbage: {
        id: "scorpio_cabbage",
        name: "Scorpio Head Cabbage",
        standard: "PNS/BAFS 19:2018",
        q10: 2.15,
        baseRespMwPerKg: 28.0,
        decayMultiplier: 1.0,
        normalPricePhpPerKg: 45.0,
        divertPricePhpPerKg: 32.0
    },
    wombok_pechay: {
        id: "wombok_pechay",
        name: "Chinese Cabbage (Wombok)",
        standard: "PNS/BAFS 38:2008",
        q10: 2.30,
        baseRespMwPerKg: 34.0,
        decayMultiplier: 0.35,
        normalPricePhpPerKg: 42.0,
        divertPricePhpPerKg: 30.0
    },
    highland_carrots: {
        id: "highland_carrots",
        name: "Highland Carrots",
        standard: "PNS/BAFS 16:2005",
        q10: 1.85,
        baseRespMwPerKg: 24.0,
        decayMultiplier: 0.45,
        normalPricePhpPerKg: 38.0,
        divertPricePhpPerKg: 26.0
    },
    iceberg_lettuce: {
        id: "iceberg_lettuce",
        name: "Benguet Iceberg Lettuce",
        standard: "PNS/BAFS 49:2007",
        q10: 2.45,
        baseRespMwPerKg: 38.0,
        decayMultiplier: 1.25,
        normalPricePhpPerKg: 65.0,
        divertPricePhpPerKg: 44.0
    },
    roma_tomatoes: {
        id: "roma_tomatoes",
        name: "Highland Roma Tomatoes",
        standard: "PNS/BAFS 17:2005",
        q10: 1.95,
        baseRespMwPerKg: 26.0,
        decayMultiplier: 0.85,
        normalPricePhpPerKg: 55.0,
        divertPricePhpPerKg: 38.0
    },
    la_trinidad_strawberries: {
        id: "la_trinidad_strawberries",
        name: "La Trinidad Strawberries",
        standard: "PNS/BAFS 142:2015",
        q10: 2.65,
        baseRespMwPerKg: 52.0,
        decayMultiplier: 1.45,
        normalPricePhpPerKg: 180.0,
        divertPricePhpPerKg: 115.0
    }
};
window.CROP_KINETICS_UI = CROP_KINETICS_UI;

const SETTLEMENT_ASSETS_UI = {
    XLM: { code: "XLM", phpPerUnit: 10000 },
    USDC: { code: "USDC", phpPerUnit: 58.5 },
    PHPX: { code: "PHPX", phpPerUnit: 1.0 }
};
window.SETTLEMENT_ASSETS_UI = SETTLEMENT_ASSETS_UI;

window.currentSimState = {
    preset: "bgt402",
    cropId: "scorpio_cabbage",
    settlementAsset: "XLM",
    truckCode: "BGT-402",
    driverName: "Mang Ramon",
    cargo: "8,000 kg Scorpio Head Cabbage",
    q10: 2.15,
    baseRespMwPerKg: 28.0,
    decayMultiplier: 1.0,
    normalPricePhpPerKg: 45.0,
    divertPricePhpPerKg: 32.0,
    divertDestination: "Bulacan Food Dehydrator Corp. (Meycauayan Dock 3)",
    hour: 4.5,
    temp: 34.2,
    rh: 54,
    vpd: 2.47,
    respRate: 179,
    freshness: 62.4,
    rul: 1.5,
    grade: "Grade 3",
    action: "1-Tap Divert Now",
    decisionCode: "EXECUTE_AUTONOMOUS_DIVERSION",
    recommendedBuyer: "Bulacan Food Dehydrator",
    recommendedPrice: 32.0,
    tonnageKg: 8000
};

function calculateVPD(tempC, rhPercent) {
    const es = 0.61078 * Math.exp((17.27 * tempC) / (tempC + 237.3));
    const vpd = es * (1 - rhPercent / 100);
    return Math.max(0.15, parseFloat(vpd.toFixed(2)));
}

function calculateRespirationRate(tempC, q10 = 2.15, baseRespMwPerKg = 28.0) {
    const baseRateAt10C = parseFloat(baseRespMwPerKg) || 28.0;
    const effectiveQ10 = parseFloat(q10) || 2.15;
    return Math.round(baseRateAt10C * Math.pow(effectiveQ10, (tempC - 10) / 10));
}

function runAIAnalysis(freshnessScore, hour, tempC, rhPercent) {
    const sim = window.currentSimState || {};
    const fScore = parseFloat(freshnessScore);
    const h = parseFloat(hour ?? sim.hour ?? 4.5);
    const temp = parseFloat(tempC ?? sim.temp ?? 34.2);
    const rh = parseFloat(rhPercent ?? sim.rh ?? 54);
    const tonnageKg = parseFloat(sim.tonnageKg || 8000);
    const q10 = parseFloat(sim.q10 || 2.15);
    const baseRespMwPerKg = parseFloat(sim.baseRespMwPerKg || 28.0);
    const normalPrice = parseFloat(sim.normalPricePhpPerKg || 45.0);
    const divertPrice = parseFloat(sim.divertPricePhpPerKg || 32.0);
    const truckCode = sim.truckCode || "BGT-402";
    const divertDest = sim.divertDestination || "Bulacan Dehydrator";
    const assetCode = String(sim.settlementAsset || "XLM").toUpperCase();
    const assetInfo = SETTLEMENT_ASSETS_UI[assetCode] || SETTLEMENT_ASSETS_UI.XLM;
    const phpPerUnit = assetInfo.phpPerUnit;

    const vpd = calculateVPD(temp, rh);
    const respRate = calculateRespirationRate(temp, q10, baseRespMwPerKg);

    let rulHours = 0;
    if (fScore > 50) {
        const decayVelocity = Math.max(2.2, (temp - 15) * 0.42);
        rulHours = Math.max(0.3, (fScore - 50) / decayVelocity);
    }

    const etaManila = Math.max(0, 13.0 - h);

    let grade = "";
    let gradePillClass = "pill pill-green";
    let gradeSub = "";
    let action = "";
    let decisionCode = "HOLD_PRIMARY_ROUTE";
    let buyerSub = "";
    let statusColor = "#15803d";
    let nsgaStatus = "";
    let evDeltaText = "";
    let bannerDesc = "";

    const highestBrokerBid = window.currentBrokerBid || 33.5;
    const normalGrossPhp = Math.round(tonnageKg * normalPrice);
    const divertGrossPhp = Math.round(tonnageKg * divertPrice);
    const divertGrossAsset = (divertGrossPhp / phpPerUnit).toFixed(2);
    const awitenFeePhp = Math.round(divertGrossPhp * 0.045);
    const driverAdvancePhp = divertPrice <= 15 ? 4500 : 6500;
    const divertNetPhp = divertGrossPhp - awitenFeePhp - driverAdvancePhp;
    const divertNetAsset = (divertNetPhp / phpPerUnit).toFixed(2);
    const manilaCollapsePhp = 120000;
    const manilaCollapseAsset = (manilaCollapsePhp / phpPerUnit).toFixed(2);
    const deltaSavedPhp = divertNetPhp - manilaCollapsePhp;

    // Biophysical safety determination:
    const thermalBreach = temp >= 32.0 && rulHours < etaManila;
    const isSafeTransit = !thermalBreach && (fScore >= 68.0 || rulHours >= etaManila) && fScore >= 65.0;

    if (isSafeTransit) {
        if (h >= 3.0 && h < 4.5 && temp >= 25.5) {
            decisionCode = "QUERY_X402_ORACLE";
            action = "Query x402 Oracle (1.00 XLM)";
            grade = fScore >= 85 ? "Grade 1" : "Grade 2";
            gradePillClass = "pill pill-blue";
            gradeSub = "Warming Pre-Alert";
            buyerSub = `Target: ₱${normalPrice.toFixed(0)}/kg · x402 Oracle`;
            statusColor = "#1d4ed8";
            nsgaStatus = "Canopy Warming · x402 Oracle Active";
            evDeltaText = `₱${normalGrossPhp.toLocaleString("en-US")}`;
            bannerDesc =
                `Canopy warming detected (<strong>${temp.toFixed(1)}°C</strong>, VPD ${vpd.toFixed(2)} kPa). ` +
                `Agent queries HTTP 402 traffic & dock oracle while Farmer Firewall keeps buyer price shielded.`;
        } else {
            decisionCode = "HOLD_PRIMARY_ROUTE";
            action = "Continue to Manila";
            statusColor = "#15803d";

            if (fScore >= 75.0) {
                grade = "Grade 1";
                gradePillClass = "pill pill-green";
                gradeSub = "Wholesale Retail Grade";
                buyerSub = `Balintawak Target: ₱${normalPrice.toFixed(0)}/kg`;
                nsgaStatus = "Safe Transit · On Track to Manila";
                evDeltaText = `₱${normalGrossPhp.toLocaleString("en-US")}`;
                bannerDesc =
                    "Cargo is healthy (<strong>" +
                    fScore.toFixed(1) +
                    "% Freshness</strong>). Stay on primary route to Balintawak Wholesale Market. Noir Farmer Firewall keeps shipment shielded.";
            } else {
                grade = "Grade 2";
                gradePillClass = "pill pill-green";
                gradeSub = "Minor Outer Wilt";
                buyerSub = `Balintawak Target: ₱${normalPrice.toFixed(0)}/kg (Low Risk)`;
                nsgaStatus = "On Track to Manila · Low Spoilage Risk";
                evDeltaText = "+₱64,000 Protected";
                bannerDesc =
                    "Cargo in safe transit (<strong>" +
                    fScore.toFixed(1) +
                    "% Freshness</strong>). Remaining Useful Life (" +
                    rulHours.toFixed(1) +
                    "h) exceeds ETA to Manila (" +
                    etaManila.toFixed(1) +
                    "h). Stay on primary route.";
            }
        }
    } else {
        // Cargo degradation threatens delivery (fScore < 65% OR thermal breach)
        if (fScore >= 50.0) {
            grade = "Grade 3";
            gradePillClass = "pill pill-amber";
            gradeSub = "Processing Tier";
            action = "1-Tap Divert Now";
            decisionCode = "EXECUTE_AUTONOMOUS_DIVERSION";
            buyerSub = `Divert Floor: ₱${divertPrice.toFixed(0)}/kg (${divertGrossAsset} ${assetCode})`;
            statusColor = "#d97706";
            nsgaStatus = "Divert Window Open [ACTION]";
            evDeltaText = (deltaSavedPhp >= 0 ? "+" : "") + "₱" + deltaSavedPhp.toLocaleString("en-US");
            const safeTruck =
                typeof window !== "undefined" && typeof window.escapeHtml === "function"
                    ? window.escapeHtml(truckCode)
                    : String(truckCode);
            const safeDest =
                typeof window !== "undefined" && typeof window.escapeHtml === "function"
                    ? window.escapeHtml(divertDest)
                    : String(divertDest);
            bannerDesc =
                `Divert Truck ${safeTruck} early to <strong>${safeDest} (@ ₱${divertPrice.toFixed(0)}/kg · ${divertGrossAsset} ${assetCode})</strong> or accept broker bid (<strong>₱` +
                highestBrokerBid.toFixed(2) +
                `/kg</strong>) to lock in <strong>₱${divertNetPhp.toLocaleString("en-US")} net (${divertNetAsset} ${assetCode})</strong> and save <strong>+₱${deltaSavedPhp.toLocaleString("en-US")}</strong>.`;
        } else {
            grade = "Grade 4";
            gradePillClass = "pill pill-red";
            gradeSub = "Severe Spoilage Risk";
            action = "Emergency Salvage";
            decisionCode = "EXECUTE_AUTONOMOUS_DIVERSION";
            buyerSub = "Feed Mill Floor: ₱12/kg (9.60 XLM)";
            statusColor = "#dc2626";
            nsgaStatus = "Wholesale Grade Lost";
            evDeltaText = "+₱85,180 Salvaged";
            bannerDesc =
                "Cargo dropped below Grade 3 (<strong>" +
                fScore.toFixed(1) +
                "%</strong>). Reroute immediately to <strong>Central Luzon Feed Mill (@ ₱12/kg)</strong> to avoid landfill loss.";
        }
    }

    // Root-cause breakdown percentages
    const rawThermal = Math.max(18, (temp - 15) * 2.8 + h * 1.6);
    const rawMoisture = Math.max(10, vpd * 11.5);
    const rawVibration = Math.max(8, 12 + Math.sin(h) * 4);
    const rawLatent = Math.max(6, 14 - h * 0.5);
    const totalRaw = rawThermal + rawMoisture + rawVibration + rawLatent;

    const pThermal = Math.round((rawThermal / totalRaw) * 100);
    const pMoisture = Math.round((rawMoisture / totalRaw) * 100);
    const pVibration = Math.round((rawVibration / totalRaw) * 100);
    const pLatent = Math.max(4, 100 - (pThermal + pMoisture + pVibration));

    window.currentSimState = {
        ...window.currentSimState,
        hour: h,
        temp: temp,
        rh: rh,
        vpd: vpd,
        respRate: respRate,
        freshness: fScore,
        rul: rulHours,
        grade: grade,
        action: action,
        decisionCode: decisionCode
    };

    const setElText = (id, text, color) => {
        const el = document.getElementById(id);
        if (el) {
            el.innerText = text;
            if (color) el.style.color = color;
        }
    };

    setElText("freshnessScore", fScore.toFixed(1) + "%", statusColor);
    setElText("tempValue", temp.toFixed(1) + "°C", temp >= 31 ? "#dc2626" : temp >= 25 ? "#d97706" : "#15803d");
    setElText("rhValue", "RH: " + Math.round(rh) + "%");
    setElText("vpdValue", vpd.toFixed(2) + " kPa");
    setElText("respValue", "Heat: " + respRate + " mW/kg");
    setElText("rulValue", rulHours.toFixed(1) + " hrs", statusColor);
    setElText("gradeSubtext", gradeSub);
    setElText("aiAction", action, statusColor);
    setElText("aiBuyerSub", buyerSub);
    setElText("nsgaStatusText", nsgaStatus, statusColor);
    setElText("liveEvDelta", evDeltaText, "#15803d");
    setElText("brokerFeedFScore", fScore.toFixed(1) + "%", statusColor);

    // Sync Centerpiece 3-Column Decision Engine Matrix (Col 1 Biophysical Trigger)
    setElText("matrixRul", rulHours.toFixed(1) + "h", rulHours < etaManila ? "#dc2626" : "#15803d");
    setElText("matrixEta", etaManila.toFixed(1) + "h", rulHours < etaManila ? "#dc2626" : "#475569");
    setElText("matrixTemp", temp.toFixed(1) + "°C", temp >= 31 ? "#dc2626" : temp >= 25 ? "#d97706" : "#15803d");
    setElText("matrixRh", Math.round(rh) + "% RH", rh <= 60 ? "#d97706" : "#15803d");
    setElText("matrixResp", respRate + " mW/kg", respRate >= 120 ? "#dc2626" : "#15803d");
    setElText("matrixVpd", vpd.toFixed(2) + " kPa", vpd >= 1.8 ? "#d97706" : "#15803d");

    const triggerBadgeEl = document.getElementById("matrixTriggerBadge");
    if (triggerBadgeEl) {
        if (decisionCode === "HOLD_PRIMARY_ROUTE") {
            triggerBadgeEl.className = "pill pill-green";
            triggerBadgeEl.innerHTML = '<span class="status-dot status-dot-green"></span> SAFE TRANSIT';
        } else if (decisionCode === "QUERY_X402_ORACLE") {
            triggerBadgeEl.className = "pill pill-blue";
            triggerBadgeEl.innerHTML = '<span class="status-dot status-dot-blue"></span> X402 ORACLE ACTIVE';
        } else {
            triggerBadgeEl.className = "pill pill-amber";
            triggerBadgeEl.innerHTML = '<span class="status-dot status-dot-amber"></span> DIVERT REQUIRED';
        }
    }

    const triggerDescEl = document.getElementById("matrixTriggerDesc");
    if (triggerDescEl) {
        if (rulHours < etaManila) {
            const gap = Math.max(0.1, etaManila - rulHours).toFixed(1);
            triggerDescEl.innerText = `RUL (${rulHours.toFixed(1)}h) < ETA (${etaManila.toFixed(1)}h) · Spoils ${gap}h before Balintawak`;
            triggerDescEl.style.color = "#991b1b";
        } else {
            triggerDescEl.innerText = `RUL (${rulHours.toFixed(1)}h) >= ETA (${etaManila.toFixed(1)}h) · Safe margin to Manila`;
            triggerDescEl.style.color = "#065f46";
        }
    }

    // Sync Tab 1 Decision Engine summary cards
    setElText("engineDecisionBadge", decisionCode);
    setElText(
        "engineLayer1Summary",
        `VPD ${vpd.toFixed(2)} kPa · ${respRate} mW/kg · RUL ${rulHours.toFixed(1)}h`
    );
    setElText(
        "engineRationaleText",
        `Hour ${h.toFixed(1)}h: RUL (${rulHours.toFixed(1)}h) vs ETA_Manila (${etaManila.toFixed(1)}h) at ${temp.toFixed(1)}°C (${respRate} mW/kg) -> ${decisionCode}`
    );

    // Sync Portal #3 Driver Mobile App temperature & route banner
    setElText(
        "driverPhoneTempBadge",
        `${temp.toFixed(1)}°C · RH ${Math.round(rh)}%`
    );

    const gradeEl = document.getElementById("aiGrade");
    if (gradeEl) {
        gradeEl.innerText = grade;
        gradeEl.className = gradePillClass;
    }

    const bannerEl = document.getElementById("rerouteBannerDesc");
    if (bannerEl) bannerEl.innerHTML = bannerDesc;

    // Sync Autonomous Diversion Decision card badge & primary action button
    const decisionBadgeEl = document.getElementById("decisionStatusBadge");
    if (decisionBadgeEl) {
        if (decisionCode === "HOLD_PRIMARY_ROUTE") {
            decisionBadgeEl.className = "pill pill-green";
            decisionBadgeEl.innerHTML = '<span class="status-dot status-dot-green"></span> SAFE TRANSIT';
        } else {
            decisionBadgeEl.className = "pill pill-amber";
            decisionBadgeEl.innerHTML = '<span class="status-dot status-dot-amber"></span> DIVERT REQUIRED';
        }
    }

    const divertBtn = document.getElementById("btnDivertAction");
    if (divertBtn) {
        if (decisionCode === "HOLD_PRIMARY_ROUTE") {
            divertBtn.innerText = "Continue to Manila (Route Safe)";
            divertBtn.className = "btn btn-outline btn-lg";
        } else {
            divertBtn.innerText = "1-Tap Divert & Advance 6.50 XLM Fuel";
            divertBtn.className = "btn btn-primary btn-lg";
        }
    }

    const veloBadge = document.getElementById("veloEscrowStatusBadge");
    if (veloBadge) {
        if (decisionCode === "HOLD_PRIMARY_ROUTE") {
            veloBadge.innerText = "Standby · Primary Route";
            veloBadge.className = "pill pill-blue";
        } else if (veloBadge.innerText === "Standby · Primary Route" || veloBadge.innerText === "Awaiting Checkout") {
            veloBadge.innerText = "Divert Window Open";
            veloBadge.className = "pill pill-amber";
        }
    }

    const updateShapBar = (valId, barId, pct) => {
        const vEl = document.getElementById(valId);
        const bEl = document.getElementById(barId);
        if (vEl) vEl.innerText = pct + "%";
        if (bEl) bEl.style.width = pct + "%";
    };

    updateShapBar("shapThermalVal", "shapThermalBar", pThermal);
    updateShapBar("shapMoistureVal", "shapMoistureBar", pMoisture);
    updateShapBar("shapVibrationVal", "shapVibrationBar", pVibration);
    updateShapBar("shapLatentVal", "shapLatentBar", pLatent);

    // Sync Farmer Firewall Badge dynamically
    const firewallBadgeEl = document.getElementById("firewallBadge");
    if (firewallBadgeEl) {
        if (decisionCode === "HOLD_PRIMARY_ROUTE" || decisionCode === "QUERY_X402_ORACLE") {
            firewallBadgeEl.className = "pill pill-green";
            firewallBadgeEl.innerHTML = '<span class="status-dot status-dot-green"></span> Firewall Active (Buyer Blind)';
        } else {
            firewallBadgeEl.className = "pill pill-amber";
            firewallBadgeEl.innerHTML = '<span class="status-dot status-dot-amber"></span> Distress Broadcast (Off-Takers Open)';
        }
    }

    // Sync EV Comparison Card in #noir-velo
    const savedPct = Math.round((deltaSavedPhp / manilaCollapsePhp) * 1000) / 10;
    setElText("evCompareManilaVal", `₱${manilaCollapsePhp.toLocaleString("en-US")} (${manilaCollapseAsset} ${assetCode})`);
    setElText("evCompareDivertLabel", `Divert to ${divertDest.split("(")[0].trim()} (@ ₱${divertPrice.toFixed(0)}/kg)`);
    setElText("evCompareDivertVal", `₱${divertNetPhp.toLocaleString("en-US")} (${divertNetAsset} ${assetCode} Net)`);
    setElText(
        "evCompareSavedBanner",
        deltaSavedPhp >= 0
            ? `+₱${deltaSavedPhp.toLocaleString("en-US")} SAVED (+${savedPct.toFixed(1)}%)`
            : `₱${divertNetPhp.toLocaleString("en-US")} SALVAGED`
    );

    // Sync 5-stage pipeline stepper unless locked to STAGE_4/STAGE_5 by live escrow/NFC actions
    if (typeof window.syncWorkflowStepper === "function") {
        const lockedStage = window.activeWorkflowStage || "";
        if (!lockedStage.startsWith("STAGE_4") && !lockedStage.startsWith("STAGE_5")) {
            if (decisionCode === "EXECUTE_AUTONOMOUS_DIVERSION") {
                window.syncWorkflowStepper("STAGE_3_DISTRESS_DIVERT_READY");
            } else if (decisionCode === "QUERY_X402_ORACLE") {
                window.syncWorkflowStepper("STAGE_2_X402_ORACLE");
            } else {
                window.syncWorkflowStepper("STAGE_1_NORMAL_TRANSIT");
            }
        }
    }
}
