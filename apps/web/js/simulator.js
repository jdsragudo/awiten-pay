// ============================================================================
// AWITEN-Pay (AWITEN.ai) — 13-Hour Corridor Simulator & Backend Telemetry Sync
// ============================================================================

let autoSimInterval = null;

const TRUCK_PRESETS = {
    bgt402: {
        id: "bgt402",
        truckCode: "BGT-402",
        driverName: "Mang Ramon",
        cargo: "8,000 kg Scorpio Head Cabbage",
        tonnageKg: 8000,
        q10: 2.15,
        normalPricePhpPerKg: 45.0,
        divertPricePhpPerKg: 32.0,
        divertDestination: "Bulacan Food Dehydrator Corp. (Meycauayan Dock 3)",
        label: "BGT-402 · Mang Ramon (8t Cabbage)",
        defaultHour: 4.5,
        baseTemp: 17.5,
        peakTemp: 36.6,
        baseRH: 86,
        minRH: 46,
        decayMultiplier: 1.0
    },
    bgt118: {
        id: "bgt118",
        truckCode: "BGT-118",
        driverName: "Kuya Efren",
        cargo: "6,500 kg Chinese Cabbage (Wombok)",
        tonnageKg: 6500,
        q10: 2.30,
        normalPricePhpPerKg: 42.0,
        divertPricePhpPerKg: 30.0,
        divertDestination: "Urdaneta Wholesale Bagsakan",
        label: "BGT-118 · Kuya Efren (6.5t Wombok)",
        defaultHour: 3.0,
        baseTemp: 16.8,
        peakTemp: 25.4,
        baseRH: 88,
        minRH: 68,
        decayMultiplier: 0.35
    },
    nvt309: {
        id: "nvt309",
        truckCode: "NVT-309",
        driverName: "Mang Berto",
        cargo: "9,000 kg Highland Carrots",
        tonnageKg: 9000,
        q10: 1.85,
        normalPricePhpPerKg: 38.0,
        divertPricePhpPerKg: 26.0,
        divertDestination: "Tarlac Regional Trading Post",
        label: "NVT-309 · Mang Berto (9t Carrots)",
        defaultHour: 2.5,
        baseTemp: 18.0,
        peakTemp: 27.5,
        baseRH: 84,
        minRH: 64,
        decayMultiplier: 0.45
    }
};

function getCorridorLocationName(hour) {
    const h = parseFloat(hour);
    if (h <= 0.5) return "BAPTC La Trinidad Loading Dock (Cool 17.5°C)";
    if (h <= 2.5) return "Buguias Mountain Dead Zone (Offline Flash Buffering)";
    if (h <= 4.0) return "TPLEX Sison Lowland Entry (x402 Oracle Queried · 1.00 XLM)";
    if (h <= 5.5) return "Tarlac / Bulacan Junction (40m Before Grade Crash [DIVERT])";
    if (h <= 7.5) return "Pulilan Bulacan Dehydrator Exit Window";
    if (h <= 10.5) return "NLEX Bocaue Overnight Traffic Gridlock";
    return "Balintawak Manila Gate (2 Tons Rotted, 6 Tons Slashed)";
}

function updateSimulation(hourValue) {
    const h = parseFloat(hourValue);
    const sim = window.currentSimState || {};
    const presetKey = sim.preset || "bgt402";
    const preset = TRUCK_PRESETS[presetKey] || TRUCK_PRESETS.bgt402;
    const activeCropId = sim.cropId || "scorpio_cabbage";
    const cropLibrary = window.CROP_KINETICS_UI || {};
    const activeCrop = cropLibrary[activeCropId] || null;
    const effectiveDecay =
        activeCrop && typeof activeCrop.decayMultiplier === "number"
            ? activeCrop.decayMultiplier
            : preset.decayMultiplier;

    const hourTextEl = document.getElementById("hourText");
    if (hourTextEl) {
        hourTextEl.innerText = h.toFixed(1) + " / 13h";
    }

    const locEl = document.getElementById("corridorLocationLabel");
    if (locEl) {
        locEl.innerText = getCorridorLocationName(h);
    }

    const sliderEl = document.getElementById("routeSlider");
    if (sliderEl && parseFloat(sliderEl.value) !== h) {
        sliderEl.value = h;
    }

    let tempC, rhPercent, freshness;

    if (
        presetKey === "bgt402" &&
        activeCropId === "scorpio_cabbage" &&
        Math.abs(h - 4.5) < 0.05
    ) {
        tempC = 34.2;
        rhPercent = 54;
        freshness = 62.4;
    } else {
        const progress = Math.min(1, Math.max(0, h / 13));
        const thermalRamp = Math.pow(progress, 0.68);
        tempC = preset.baseTemp + (preset.peakTemp - preset.baseTemp) * thermalRamp;
        rhPercent = preset.baseRH - (preset.baseRH - preset.minRH) * thermalRamp;
        freshness = Math.max(18.0, 96.0 - h * 7.45 * effectiveDecay);
    }

    const stopHours = [0, 1, 2, 3, 4, 4.5, 6, 7, 8.5, 10, 11.5, 13];
    const freshnessCurve = stopHours.map((stopH) => {
        if (
            presetKey === "bgt402" &&
            activeCropId === "scorpio_cabbage" &&
            stopH === 4.5 &&
            Math.abs(h - 4.5) < 0.2
        ) {
            return 62.4;
        }
        const delta = Math.max(0, h - 4.5) * 0.6 * effectiveDecay;
        const val = 96.0 - stopH * 5.65 * effectiveDecay - delta;
        return parseFloat(Math.max(15, val).toFixed(1));
    });

    const tempCurve = stopHours.map((stopH) => {
        const p = Math.pow(stopH / 13, 0.68);
        const t = preset.baseTemp + (preset.peakTemp - preset.baseTemp) * p;
        return parseFloat(t.toFixed(1));
    });

    if (typeof updateChartData === "function") {
        updateChartData(freshnessCurve, tempCurve);
    }

    if (typeof runAIAnalysis === "function") {
        runAIAnalysis(freshness, h, tempC, rhPercent);
    }

    if (typeof syncDriverAppViewForHour === "function") {
        syncDriverAppViewForHour(h);
    }

    // Keep Live Sensor Override inputs synced when user isn't editing them
    const customTempInput = document.getElementById("customTempInput");
    const customRhInput = document.getElementById("customRhInput");
    if (customTempInput && document.activeElement !== customTempInput) {
        customTempInput.value = parseFloat(tempC.toFixed(1));
    }
    if (customRhInput && document.activeElement !== customRhInput) {
        customRhInput.value = Math.round(rhPercent);
    }

    // Zero-Click Autonomous Agent triggers
    if (window.autonomousAgentMode !== false) {
        // Reset triggers when scrubbing backwards to safe/good hours
        if (h < 3.0) {
            window.hasTriggeredOracleHour3 = false;
            window.hasLoggedOracleGateWarning = false;
        }
        if (
            h < 4.5 ||
            (window.currentSimState &&
                window.currentSimState.decisionCode === "HOLD_PRIMARY_ROUTE")
        ) {
            window.hasTriggeredDiversionHour45 = false;
        }

        // Hour 3.0 x402 Oracle Query with strict wallet gate
        if (h >= 3.0 && !window.hasTriggeredOracleHour3) {
            if (!window.connectedVeloWalletAddress) {
                if (!window.hasLoggedOracleGateWarning) {
                    window.hasLoggedOracleGateWarning = true;
                    if (typeof appendTerminalLogUI === "function") {
                        appendTerminalLogUI(
                            "ORACLE GATE",
                            "1.00 XLM query held: Connect Velo Wallet to authorize autonomous payment."
                        );
                    }
                }
            } else {
                window.hasTriggeredOracleHour3 = true;
                if (typeof executeAutonomousOracleQueryUI === "function") {
                    executeAutonomousOracleQueryUI();
                }
            }
        }

        // Hour 4.5 Autonomous Diversion Flow (only when biophysical decision requires diversion)
        if (h >= 4.5 && !window.hasTriggeredDiversionHour45) {
            if (
                window.currentSimState &&
                window.currentSimState.decisionCode === "EXECUTE_AUTONOMOUS_DIVERSION"
            ) {
                if (window.connectedVeloWalletAddress) {
                    window.hasTriggeredDiversionHour45 = true;
                    if (typeof triggerAutonomousDiversionFlow === "function") {
                        triggerAutonomousDiversionFlow(
                            "Bulacan Food Dehydrator (Contracted Floor)",
                            32.0,
                            { zeroClick: true }
                        );
                    }
                }
            }
        }
    }

    // Asynchronously notify the backend DecisionEngine if Express server is active
    fetch("/api/agent/evaluate-telemetry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            presetId: presetKey,
            cropId: activeCropId,
            settlementAsset: (sim && sim.settlementAsset) || "XLM",
            hour: h,
            tempC: parseFloat(tempC.toFixed(1)),
            rhPercent: Math.round(rhPercent),
            freshness: parseFloat(freshness.toFixed(1)),
            tonnageKg: preset.tonnageKg
        })
    }).catch(() => {});
}

function switchTruckPreset(presetKey) {
    window.hasTriggeredOracleHour3 = false;
    window.hasTriggeredDiversionHour45 = false;
    window.hasLoggedOracleGateWarning = false;

    const preset = TRUCK_PRESETS[presetKey] || TRUCK_PRESETS.bgt402;
    const presetToCrop = {
        bgt402: "scorpio_cabbage",
        bgt118: "wombok_pechay",
        nvt309: "highland_carrots"
    };
    const mappedCropId = presetToCrop[preset.id] || "scorpio_cabbage";
    const cropInfo = (window.CROP_KINETICS_UI && window.CROP_KINETICS_UI[mappedCropId]) || null;

    if (window.currentSimState) {
        window.currentSimState.preset = preset.id;
        window.currentSimState.cropId = mappedCropId;
        window.currentSimState.truckCode = preset.truckCode;
        window.currentSimState.driverName = preset.driverName;
        window.currentSimState.cargo = preset.cargo;
        window.currentSimState.tonnageKg = preset.tonnageKg;
        window.currentSimState.q10 = preset.q10;
        window.currentSimState.baseRespMwPerKg = cropInfo ? cropInfo.baseRespMwPerKg : 28.0;
        window.currentSimState.decayMultiplier = preset.decayMultiplier;
        window.currentSimState.normalPricePhpPerKg = preset.normalPricePhpPerKg;
        window.currentSimState.divertPricePhpPerKg = preset.divertPricePhpPerKg;
        window.currentSimState.divertDestination = preset.divertDestination;
    }

    const cropSelectEl = document.getElementById("cropProfileSelect");
    if (cropSelectEl) {
        cropSelectEl.value = mappedCropId;
    }

    const bannerLabel = document.getElementById("activeTruckBannerLabel");
    if (bannerLabel) {
        bannerLabel.innerText = preset.label;
    }

    const cargoMetaEl = document.getElementById("activeCargoMeta");
    if (cargoMetaEl) {
        cargoMetaEl.innerText = `Driver: ${preset.driverName} · ${preset.cargo} · Q10 ${preset.q10.toFixed(2)}`;
    }

    const truckSelectEl = document.getElementById("truckSelect");
    if (truckSelectEl) {
        truckSelectEl.value = preset.id;
    }

    document.querySelectorAll(".fleet-pill-btn").forEach((btn) => {
        btn.classList.toggle("active", btn.getAttribute("data-preset") === preset.id);
    });

    const brokerLotBadge = document.getElementById("brokerLotBadge");
    if (brokerLotBadge) {
        brokerLotBadge.innerText = `LOT #${preset.truckCode}`;
    }
    const brokerLotTitle = document.getElementById("brokerLotTitle");
    if (brokerLotTitle) {
        brokerLotTitle.innerText = preset.cargo;
    }
    if (typeof window.updateBidTotalPreview === "function") {
        window.updateBidTotalPreview();
    }

    updateSimulation(preset.defaultHour);

    if (typeof showNotification === "function") {
        showNotification("Viewing " + preset.label);
    }
}
window.switchTruckPreset = switchTruckPreset;

function switchCropProfileUI(cropId) {
    const library = window.CROP_KINETICS_UI || {};
    const crop = library[cropId];
    if (!crop || !window.currentSimState) return;

    window.currentSimState.cropId = crop.id;
    window.currentSimState.q10 = crop.q10;
    window.currentSimState.baseRespMwPerKg = crop.baseRespMwPerKg;
    window.currentSimState.decayMultiplier = crop.decayMultiplier;
    window.currentSimState.normalPricePhpPerKg = crop.normalPricePhpPerKg;
    window.currentSimState.divertPricePhpPerKg = crop.divertPricePhpPerKg;

    const tonnageKg = window.currentSimState.tonnageKg || 8000;
    const driverName = window.currentSimState.driverName || "Mang Ramon";
    const cargoMetaEl = document.getElementById("activeCargoMeta");
    if (cargoMetaEl) {
        cargoMetaEl.innerText = `Driver: ${driverName} · ${tonnageKg.toLocaleString("en-US")} kg ${crop.name} (${crop.standard}) · Q10 ${crop.q10.toFixed(2)}`;
    }

    const h = parseFloat(window.currentSimState.hour ?? 4.5);
    updateSimulation(h);

    if (typeof appendTerminalLogUI === "function") {
        appendTerminalLogUI(
            "PERCEIVE",
            `Switched crop kinetics to ${crop.name} (${crop.standard}, Q10=${crop.q10.toFixed(2)}, Floor=₱${crop.divertPricePhpPerKg}/kg).`
        );
    }
}
window.switchCropProfileUI = switchCropProfileUI;

function switchSettlementAssetUI(assetCode) {
    const code = String(assetCode || "XLM").toUpperCase();
    if (!window.currentSimState) return;
    window.currentSimState.settlementAsset = code;
    const h = parseFloat(window.currentSimState.hour ?? 4.5);
    updateSimulation(h);
    if (typeof showNotification === "function") {
        showNotification(`[RAIL] Settlement quotes switched to ${code}.`);
    }
}
window.switchSettlementAssetUI = switchSettlementAssetUI;

async function applyCustomSensorOverride() {
    const tempInput = document.getElementById("customTempInput");
    const rhInput = document.getElementById("customRhInput");
    const tempC = parseFloat(tempInput ? tempInput.value : 34.2);
    const rhPercent = parseFloat(rhInput ? rhInput.value : 54);

    if (isNaN(tempC) || tempC < 5 || tempC > 55 || isNaN(rhPercent) || rhPercent < 10 || rhPercent > 100) {
        if (typeof showNotification === "function") {
            showNotification("Enter valid sensor bounds: Temp 5-55°C and RH 10-100%.", "#dc2626");
        }
        return;
    }

    const sim = window.currentSimState || {};
    const presetKey = sim.preset || "bgt402";
    const preset = TRUCK_PRESETS[presetKey] || TRUCK_PRESETS.bgt402;
    const h = parseFloat(sim.hour ?? preset.defaultHour ?? 4.5);

    // Adjust freshness gently if user overrides a severe thermal spike
    let freshness = parseFloat(sim.freshness ?? 62.4);
    if (tempC >= 35.0 && freshness > 64.0) {
        freshness = 62.4;
    }

    if (typeof runAIAnalysis === "function") {
        runAIAnalysis(freshness, h, tempC, rhPercent);
    }

    let ingestMsg = `Sensor frame applied (${preset.truckCode} @ ${h.toFixed(1)}h: Tc=${tempC.toFixed(1)}°C, RH=${Math.round(rhPercent)}%)`;

    try {
        const res = await fetch("/api/agent/ingest-telemetry", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                presetId: presetKey,
                cropId: sim.cropId || "scorpio_cabbage",
                settlementAsset: sim.settlementAsset || "XLM",
                hour: h,
                tempC,
                rhPercent: Math.round(rhPercent),
                freshness,
                tonnageKg: sim.tonnageKg || preset.tonnageKg,
                offerPricePhpPerKg: sim.divertPricePhpPerKg || preset.divertPricePhpPerKg
            })
        });
        const data = await res.json();
        if (data && data.ok && data.evaluation) {
            const ev = data.evaluation;
            if (typeof runAIAnalysis === "function") {
                runAIAnalysis(
                    ev.telemetry.freshness,
                    ev.telemetry.hour,
                    ev.telemetry.tempC,
                    ev.telemetry.rhPercent
                );
            }
            ingestMsg = `Ingested live frame (${ev.presetId.toUpperCase()} @ ${ev.telemetry.hour.toFixed(1)}h: Tc=${ev.telemetry.tempC.toFixed(1)}°C, RH=${ev.telemetry.rhPercent}%, VPD=${ev.telemetry.vpd.toFixed(2)} kPa, R_resp=${ev.telemetry.respirationMwPerKg} mW/kg -> ${ev.decision})`;
        }
    } catch {
        // Offline fallback already updated KPIs via runAIAnalysis
    }

    if (typeof appendTerminalLogUI === "function") {
        appendTerminalLogUI("PERCEIVE", ingestMsg);
    }
    if (typeof showNotification === "function") {
        showNotification(`[SENSOR] ${tempC.toFixed(1)}°C / ${Math.round(rhPercent)}% RH applied.`);
    }
}
window.applyCustomSensorOverride = applyCustomSensorOverride;

function toggleAutoSimulation() {
    const playBtn = document.getElementById("simPlayBtn");
    const sliderEl = document.getElementById("routeSlider");

    if (autoSimInterval) {
        clearInterval(autoSimInterval);
        autoSimInterval = null;
        if (playBtn) {
            playBtn.innerText = "Play Route";
        }
        return;
    }

    if (playBtn) {
        playBtn.innerText = "Pause Route";
    }

    let currentHour = sliderEl ? parseFloat(sliderEl.value) : 0;
    if (currentHour >= 12.5) currentHour = 0;

    autoSimInterval = setInterval(() => {
        currentHour += 0.5;
        if (currentHour > 13.0) {
            clearInterval(autoSimInterval);
            autoSimInterval = null;
            if (playBtn) {
                playBtn.innerText = "Play Route";
            }
            return;
        }
        updateSimulation(currentHour);
    }, 900);
}
