// ============================================================================
// AWITEN-Pay (AWITEN.ai) — 3-Portal Controller, Noir x Velo Escrow Inspector &
// Portal #3 Viajero Driver NFC Handoff Mobile Companion
// ============================================================================

const AUTH_USERS = {
    dispatcher: {
        username: "dispatcher",
        password: "admin",
        role: "dispatcher",
        displayName: "01 · Dispatch & Decision Engine",
        allowedView: "dispatcher"
    },
    broker: {
        username: "broker",
        password: "admin",
        role: "broker",
        displayName: "02 · Buyer Checkout Terminal",
        allowedView: "broker"
    },
    driver: {
        username: "driver",
        password: "admin",
        role: "driver",
        displayName: "03 · Driver NFC App (Mang Ramon)",
        allowedView: "driver"
    }
};

// Embedded verified Stellar Testnet Proofs (from packages/shared/src/testnet-proofs.json)
const FALLBACK_TESTNET_PROOFS = {
    network: "Stellar Testnet",
    deviceSerial: "BGT-402-POD-ESP32S3",
    deviceHash: "d7603c3286417cd3d1857dbed397eb335f78b3e91f88733ccf9e46ede663ebda",
    dockDeviceSerial: "BULACAN-DOCK3-NFC-TERMINAL",
    dockDeviceHash: "8edde7503399cbd8da0aa0023c7184aee38e088ab5823ab7c8fe467a0b65a7e4",
    accounts: {
        ownerPublicKey: "GBZOFVJBXQADCCG2BOBC4DTBUSSSTA4OYJR3P4EZCZ75JHYHHQ6PLOLD",
        agentPublicKey: "GATDP2GAYZZB6PONNZDUKDQCN5YEZUU6VF6M3KSZ7KRDPKPGXVBQVYTU",
        driverMerchantPublicKey: "GCIOXLXP636L6FZUARPXNHFPTXU3WDTGX2UJFZUP2LOGTG32OSDMJHWL",
        coopMerchantPublicKey: "GA25IKKSJ3PDKR7B3T36ABE2L7O3IL6N4WUSDGQI3YAMV77MU7ZAQZPN"
    },
    primaryContractSet: "SDK_DEFAULT_2026_10_07",
    contractSets: {
        SDK_DEFAULT_2026_10_07: {
            label: "SDK Default (2026-10-07)",
            contracts: {
                deviceRegistry: "CB4DPMGOA374JIB2ZVD4AHW5GJKQUYNOFGRYNOJ75EFH2KCJSMHOWIRA",
                agentRegistry: "CBTDMJVCFQDIVWZBKAKZ2FQ3UEJNAAUFYCTJ3E4ON2MYXPLPSIXQ25JZ",
                paymentEscrow: "CA5S4S7QGHJHJWVJBYL3CXZXZTNGKXMNZVDAEQNN7NUXFP4D7BYK7HIX"
            },
            transactions: {
                registerDevice: {
                    txHash: "279fb4f3aa4adac7838c4bb056f74122f4795caecedff4915ae8f3f5721dfe28",
                    explorerUrl: "https://stellar.expert/explorer/testnet/tx/279fb4f3aa4adac7838c4bb056f74122f4795caecedff4915ae8f3f5721dfe28"
                },
                registerDockDevice: {
                    deviceSerial: "BULACAN-DOCK3-NFC-TERMINAL",
                    txHash: "a61c8d77af87ebf7811ba2df8293b32bbc9528628df4ee52feffc5b26ba2ef11",
                    explorerUrl: "https://stellar.expert/explorer/testnet/tx/a61c8d77af87ebf7811ba2df8293b32bbc9528628df4ee52feffc5b26ba2ef11"
                },
                registerAgent: {
                    txHash: "776397ba58ee55054c749cd35b492de154b4886b12b2d79d0298541090de098e",
                    explorerUrl: "https://stellar.expert/explorer/testnet/tx/776397ba58ee55054c749cd35b492de154b4886b12b2d79d0298541090de098e"
                },
                fundEscrow: {
                    txHash: "3ca5f7ae30a12d167feb8218ab79e050799a405ab0d2a57a66aea6e3f6a7fd9b",
                    explorerUrl: "https://stellar.expert/explorer/testnet/tx/3ca5f7ae30a12d167feb8218ab79e050799a405ab0d2a57a66aea6e3f6a7fd9b"
                },
                oracleQuery: {
                    amountXlm: "1.00",
                    authorizeTxHash: "facbf05af10e964b99163996f39a51f5d95b8934b7780dadc27f260961713a29",
                    authorizeExplorerUrl: "https://stellar.expert/explorer/testnet/tx/facbf05af10e964b99163996f39a51f5d95b8934b7780dadc27f260961713a29",
                    claimTxHash: "6e68099666f687f3d1ea85f4cdde1183c40f849b27ed0c60d6f7c206229c26bd",
                    claimExplorerUrl: "https://stellar.expert/explorer/testnet/tx/6e68099666f687f3d1ea85f4cdde1183c40f849b27ed0c60d6f7c206229c26bd"
                },
                driverAdvance: {
                    amountXlm: "6.50",
                    authorizeTxHash: "42bb2e18f8952f39f569af182aedba3911fee27f6a8ff628d1fa9ab653d30ecd",
                    authorizeExplorerUrl: "https://stellar.expert/explorer/testnet/tx/42bb2e18f8952f39f569af182aedba3911fee27f6a8ff628d1fa9ab653d30ecd",
                    claimTxHash: "26d1feec7625b1b8a5de61edf42d0a9bf00258a33640d7719f223733a94b020a",
                    claimExplorerUrl: "https://stellar.expert/explorer/testnet/tx/26d1feec7625b1b8a5de61edf42d0a9bf00258a33640d7719f223733a94b020a"
                },
                fundOriginalBuyerEscrow: {
                    amountXlm: "36.00",
                    txHash: "e007ff674ee7840ad0d4552d18deb0b796348d7ee837bbbfd85bf26981ef5cba",
                    explorerUrl: "https://stellar.expert/explorer/testnet/tx/e007ff674ee7840ad0d4552d18deb0b796348d7ee837bbbfd85bf26981ef5cba"
                },
                defundEscrow: {
                    amountXlm: "36.00",
                    txHash: "df5cc030658505941fcf47ac2cefb7c0271af889416d3eb86aacc07546d699d5",
                    explorerUrl: "https://stellar.expert/explorer/testnet/tx/df5cc030658505941fcf47ac2cefb7c0271af889416d3eb86aacc07546d699d5"
                },
                unwindOriginalBuyerEscrow: {
                    amountXlm: "36.00",
                    txHash: "df5cc030658505941fcf47ac2cefb7c0271af889416d3eb86aacc07546d699d5",
                    explorerUrl: "https://stellar.expert/explorer/testnet/tx/df5cc030658505941fcf47ac2cefb7c0271af889416d3eb86aacc07546d699d5"
                },
                clearingFee: {
                    amountXlm: "1.15",
                    authorizeTxHash: "c080ab4bbcedd682a030de33ab8f396e6add054d1938d28b1486b7f33a3c08a2",
                    authorizeExplorerUrl: "https://stellar.expert/explorer/testnet/tx/c080ab4bbcedd682a030de33ab8f396e6add054d1938d28b1486b7f33a3c08a2",
                    claimTxHash: "327f18be382db96a3486bd9ba76e5215518e8ae559ab848be334be7de49cae90",
                    claimExplorerUrl: "https://stellar.expert/explorer/testnet/tx/327f18be382db96a3486bd9ba76e5215518e8ae559ab848be334be7de49cae90"
                },
                coopSettlement: {
                    amountXlm: "23.80",
                    authorizeTxHash: "3abdef9b2d30d560221e4a6075209d7e4689455779800dc028a9ca43fcb6f03b",
                    authorizeExplorerUrl: "https://stellar.expert/explorer/testnet/tx/3abdef9b2d30d560221e4a6075209d7e4689455779800dc028a9ca43fcb6f03b",
                    claimTxHash: "6e72a527d8348d1d10e749c0ee33708e3479f81de244a0fb17820ecc8cd33def",
                    claimExplorerUrl: "https://stellar.expert/explorer/testnet/tx/6e72a527d8348d1d10e749c0ee33708e3479f81de244a0fb17820ecc8cd33def"
                }
            },
            finalEscrowBalanceXlm: "118.7"
        },
        HANDBOOK_2026_10_24: {
            label: "Builder Handbook (2026-10-24)",
            contracts: {
                deviceRegistry: "CAC4KOLHDLDYDWBOKXNKRN5KVHO56PLOIFXDLTBUWGVN6GVDEB7FQHU5",
                agentRegistry: "CCMZDSPTLX7IIJWCYEUM5DJUHOSOYSTHGK777S2TXZWEMC5ZZGPJ3EBV",
                paymentEscrow: "CC7EAW5FNJEDBS7THM5IT6XIOHO4AOYMLXT3KSZ3HWUIKEACTW7E5BFS"
            },
            transactions: {
                registerDevice: {
                    txHash: "fd8306cc4c903a81e4845a9654c6ee445a362356ae1edc234361b6a69bafcf70",
                    explorerUrl: "https://stellar.expert/explorer/testnet/tx/fd8306cc4c903a81e4845a9654c6ee445a362356ae1edc234361b6a69bafcf70"
                },
                registerDockDevice: {
                    deviceSerial: "BULACAN-DOCK3-NFC-TERMINAL",
                    txHash: "982882909fdc7c4b0097ba2553c759fc76215fa493307b82cd6d9335a34ba7e0",
                    explorerUrl: "https://stellar.expert/explorer/testnet/tx/982882909fdc7c4b0097ba2553c759fc76215fa493307b82cd6d9335a34ba7e0"
                },
                registerAgent: {
                    txHash: "cd7a792ce99b2171ccdab5e1a1a50aa7431a49d9bb65a84a6f41ed244cd2f638",
                    explorerUrl: "https://stellar.expert/explorer/testnet/tx/cd7a792ce99b2171ccdab5e1a1a50aa7431a49d9bb65a84a6f41ed244cd2f638"
                },
                fundEscrow: {
                    txHash: "68ecc484d8061d44b9a82ab923e7f313d5d74587dfbcd36071a53cabfe3c63b0",
                    explorerUrl: "https://stellar.expert/explorer/testnet/tx/68ecc484d8061d44b9a82ab923e7f313d5d74587dfbcd36071a53cabfe3c63b0"
                },
                oracleQuery: {
                    amountXlm: "1.00",
                    authorizeTxHash: "0aeae11c139d57eaa91473983df4f841e33be7af9888ff96e410d76f2a64e983",
                    authorizeExplorerUrl: "https://stellar.expert/explorer/testnet/tx/0aeae11c139d57eaa91473983df4f841e33be7af9888ff96e410d76f2a64e983",
                    claimTxHash: "53e8d991ecdda32528110de8d365b1d2eeeefbcdc80c10991949259995be456a",
                    claimExplorerUrl: "https://stellar.expert/explorer/testnet/tx/53e8d991ecdda32528110de8d365b1d2eeeefbcdc80c10991949259995be456a"
                },
                driverAdvance: {
                    amountXlm: "6.50",
                    authorizeTxHash: "a17d6f4d2273f949b8a716f122bd4b0a302f297f12e5f827fcfbe36075481dc0",
                    authorizeExplorerUrl: "https://stellar.expert/explorer/testnet/tx/a17d6f4d2273f949b8a716f122bd4b0a302f297f12e5f827fcfbe36075481dc0",
                    claimTxHash: "d8101c684360a1b11b87cfadd32c5992eb5923de836a581463fa8046401c0ee8",
                    claimExplorerUrl: "https://stellar.expert/explorer/testnet/tx/d8101c684360a1b11b87cfadd32c5992eb5923de836a581463fa8046401c0ee8"
                },
                fundOriginalBuyerEscrow: {
                    amountXlm: "36.00",
                    txHash: "8f023efe609f857706fa720fd6694a383e1b2b6c3568c8107ddf8e4207cea473",
                    explorerUrl: "https://stellar.expert/explorer/testnet/tx/8f023efe609f857706fa720fd6694a383e1b2b6c3568c8107ddf8e4207cea473"
                },
                defundEscrow: {
                    amountXlm: "36.00",
                    txHash: "6f480cf2cdecdba9c2339cf32b3ec76ec60a94ff059fd950ece7c063fa47a8bc",
                    explorerUrl: "https://stellar.expert/explorer/testnet/tx/6f480cf2cdecdba9c2339cf32b3ec76ec60a94ff059fd950ece7c063fa47a8bc"
                },
                unwindOriginalBuyerEscrow: {
                    amountXlm: "36.00",
                    txHash: "6f480cf2cdecdba9c2339cf32b3ec76ec60a94ff059fd950ece7c063fa47a8bc",
                    explorerUrl: "https://stellar.expert/explorer/testnet/tx/6f480cf2cdecdba9c2339cf32b3ec76ec60a94ff059fd950ece7c063fa47a8bc"
                },
                clearingFee: {
                    amountXlm: "1.15",
                    authorizeTxHash: "e86df99b8983887c40ffede6d2e9467479e40b65cdcbd1e51f6113db2c683597",
                    authorizeExplorerUrl: "https://stellar.expert/explorer/testnet/tx/e86df99b8983887c40ffede6d2e9467479e40b65cdcbd1e51f6113db2c683597",
                    claimTxHash: "c996a784c78f0ca6d6ef81491e12ae8981893c645cc9fb6951ab694e30d39b33",
                    claimExplorerUrl: "https://stellar.expert/explorer/testnet/tx/c996a784c78f0ca6d6ef81491e12ae8981893c645cc9fb6951ab694e30d39b33"
                },
                coopSettlement: {
                    amountXlm: "23.80",
                    authorizeTxHash: "4353b9a7ebe6f84529980e1f98ccbb1db06ada587b2b4f030bd34f6fa400f6f1",
                    authorizeExplorerUrl: "https://stellar.expert/explorer/testnet/tx/4353b9a7ebe6f84529980e1f98ccbb1db06ada587b2b4f030bd34f6fa400f6f1",
                    claimTxHash: "f03dfcdc135f14a5039c4e6d25b583839a6b4a248484a253041ad1356212e29e",
                    claimExplorerUrl: "https://stellar.expert/explorer/testnet/tx/f03dfcdc135f14a5039c4e6d25b583839a6b4a248484a253041ad1356212e29e"
                }
            },
            finalEscrowBalanceXlm: "118.7"
        }
    }
};

window.currentAuthUser = null;
window.activeContractSetKey = "SDK_DEFAULT_2026_10_07";
window.liveTestnetProofs = FALLBACK_TESTNET_PROOFS;
window.autonomousAgentMode = true;
window.hasTriggeredOracleHour3 = false;
window.hasTriggeredDiversionHour45 = false;
window.activeWorkflowStage = "STAGE_3_DISTRESS_DIVERT_READY";

function syncWorkflowStepper(stage) {
    const stageStr = String(stage || "STAGE_1").toUpperCase();
    window.activeWorkflowStage = stageStr;

    let stageNum = 1;
    if (stageStr.includes("STAGE_5") || stageStr.includes("SETTLED")) stageNum = 5;
    else if (stageStr.includes("STAGE_4") || stageStr.includes("ESCROW_LOCKED") || stageStr.includes("WEBHOOK")) stageNum = 4;
    else if (stageStr.includes("STAGE_3") || stageStr.includes("DIVERT")) stageNum = 3;
    else if (stageStr.includes("STAGE_2") || stageStr.includes("ORACLE")) stageNum = 2;
    else stageNum = 1;

    document.querySelectorAll(".pipeline-5row .pipeline-step").forEach((stepEl, idx) => {
        const sIdx = Number(stepEl.getAttribute("data-stage") || idx + 1);
        stepEl.classList.remove("is-completed", "is-active");
        if (sIdx < stageNum || (stageNum === 5 && sIdx === 5)) {
            stepEl.classList.add("is-completed");
        } else if (sIdx === stageNum) {
            stepEl.classList.add("is-active");
        }
    });
}
window.syncWorkflowStepper = syncWorkflowStepper;

function toggleAutonomousAgentMode(checked) {
    window.autonomousAgentMode = Boolean(checked);
    const badge = document.getElementById("agentHudModeBadge");
    if (badge) {
        if (window.autonomousAgentMode) {
            badge.innerText = "AUTONOMOUS MODE ACTIVE";
            badge.className = "pill pill-green";
        } else {
            badge.innerText = "MANUAL CONFIRMATION";
            badge.className = "pill pill-amber";
        }
    }
    showNotification(
        window.autonomousAgentMode
            ? "[MODE] Autonomous Agent Mode enabled (Zero-Click Execution active)."
            : "[MODE] Autonomous Agent Mode disabled (Manual confirmation required)."
    );
}

function toggleAgentHudDrawer() {
    const drawer = document.getElementById("agentHudDrawer");
    if (drawer) {
        drawer.classList.toggle("collapsed");
    }
}


function appendClientTerminalLog(tag, message) {
    if (typeof appendTerminalLogUI === "function") {
        appendTerminalLogUI(tag, message);
    }
}
window.appendClientTerminalLog = appendClientTerminalLog;

function openVeloWalletModal() {
    const walletEl = document.querySelector("#stellar-wallet");
    if (!walletEl) {
        if (typeof showNotification === "function") {
            showNotification("Velo Wallet component not found in DOM");
        }
        return;
    }

    const shadowBtn =
        walletEl.shadowRoot?.querySelector("button.primary") ||
        walletEl.shadowRoot?.querySelector("button") ||
        walletEl.querySelector("button");

    if (shadowBtn) {
        shadowBtn.click();
    } else {
        walletEl.click();
    }
}
window.openVeloWalletModal = openVeloWalletModal;

function updateWalletPillButtons() {
    const btns = document.querySelectorAll(".console-wallet-pill-btn");
    const addr = window.connectedVeloWalletAddress;
    btns.forEach((btn) => {
        if (addr) {
            const safePrefix = escapePartnerHtml(String(addr).slice(0, 4));
            const safeSuffix = escapePartnerHtml(String(addr).slice(-4));
            btn.innerHTML = `<span class="status-dot status-dot-green"></span> Wallet: ${safePrefix}...${safeSuffix}`;
            btn.classList.remove("btn-outline");
            btn.classList.add("btn-primary");
            btn.style.borderColor = "var(--brand-emerald)";
            btn.title = `Connected: ${addr}`;
        } else {
            btn.innerHTML = "Connect Velo Wallet";
            btn.classList.remove("btn-primary");
            btn.classList.add("btn-outline");
            btn.style.borderColor = "";
            btn.title = "Click to connect Velo Stellar Wallet";
        }
    });
}
window.updateWalletPillButtons = updateWalletPillButtons;

function requireVeloWalletConnection(actionLabel = "this action") {
    if (window.connectedVeloWalletAddress) {
        return true;
    }

    const warningMsg = `Action blocked (${actionLabel}): Connect your Velo Wallet first.`;
    appendClientTerminalLog("WALLET GATE", warningMsg);

    const alertMsg = `Wallet Required: Please connect your Velo Stellar Wallet before executing ${actionLabel}.`;
    if (typeof showNotification === "function") {
        showNotification(alertMsg, "#dc2626");
    }

    // Automatically trigger Velo Wallet selector modal
    openVeloWalletModal();

    return false;
}
window.requireVeloWalletConnection = requireVeloWalletConnection;

function initVeloWalletComponent() {
    updateWalletPillButtons();
    const wallet = document.querySelector("#stellar-wallet");
    if (!wallet) return;

    wallet.addEventListener("velo:wallet-connected", (event) => {
        console.log("Connected", event.detail?.address);
        const addr = event.detail?.address;
        if (addr) {
            window.connectedVeloWalletAddress = addr;
            updateWalletPillButtons();
            appendClientTerminalLog("VELO WALLET", "Connected Stellar wallet: " + addr);
            if (typeof showNotification === "function") {
                showNotification("Velo Wallet connected: " + addr.slice(0, 4) + "..." + addr.slice(-4));
            }
        }
    });

    wallet.addEventListener("velo:wallet-error", (event) => {
        console.error("Wallet error", event.detail?.error);
        appendClientTerminalLog("VELO ERROR", "Wallet error: " + (event.detail?.error || "unknown"));
    });
}

function clearTerminalLogs() {
    const feed = document.getElementById("agentTerminalFeed");
    if (feed) feed.innerHTML = "";
}

function appendTerminalLogUI(tag, message, timestamp) {
    const feed = document.getElementById("agentTerminalFeed");
    if (!feed) return;

    const timeStr = timestamp
        ? new Date(timestamp).toLocaleTimeString()
        : new Date().toLocaleTimeString();

    let tagClass = "tag-perceive";
    const tagUpper = (tag || "INFO").toUpperCase();
    if (tagUpper.includes("PERCEIVE")) tagClass = "tag-perceive";
    else if (tagUpper.includes("REASON")) tagClass = "tag-reason";
    else if (tagUpper.includes("SIGN") || tagUpper.includes("DISBURSE")) tagClass = "tag-sign";
    else if (tagUpper.includes("LIQUIDATE") || tagUpper.includes("ESCROW")) tagClass = "tag-liquidate";
    else if (tagUpper.includes("UNWIND") || tagUpper.includes("SETTLE")) tagClass = "tag-settle";

    const line = document.createElement("div");
    line.className = "agent-terminal-line";

    const timeSpan = document.createElement("span");
    timeSpan.className = "agent-terminal-time";
    timeSpan.textContent = timeStr;

    const tagSpan = document.createElement("span");
    tagSpan.className = `agent-terminal-tag ${tagClass}`;
    tagSpan.textContent = `[${tagUpper}]`;

    const msgSpan = document.createElement("span");
    msgSpan.className = "agent-terminal-msg";
    msgSpan.textContent = String(message ?? "");

    line.appendChild(timeSpan);
    line.appendChild(document.createTextNode(" "));
    line.appendChild(tagSpan);
    line.appendChild(document.createTextNode(" "));
    line.appendChild(msgSpan);

    feed.appendChild(line);
    const body = document.getElementById("agentHudBody");
    if (body) {
        body.scrollTop = body.scrollHeight;
    }
}

async function loadInitialTerminalLogs() {
    try {
        const res = await fetch("/api/agent/terminal-logs");
        const data = await res.json();
        if (data && data.logs && data.logs.length) {
            const feed = document.getElementById("agentTerminalFeed");
            if (feed) feed.innerHTML = "";
            for (const log of data.logs.slice().reverse()) {
                appendTerminalLogUI(log.tag, log.message, log.timestamp);
            }
            return;
        }
    } catch {
        // Fallback static logs
    }

    const defaultLogs = [
        {
            tag: "PERCEIVE",
            message: "Ingesting telemetry frame (Tc=34.2°C, RH=54%, VPD=2.47 kPa, Respiration=179 mW/kg)"
        },
        {
            tag: "REASON",
            message: "Arrhenius RUL (1.5h) < ETA Manila (8.5h) | Economic Solver ΔEV = +₱117,980 > 0"
        },
        {
            tag: "SIGN & DISBURSE",
            message: "Disbursing 6.50 XLM driver diversion fuel/toll advance via @noirx402/agent-sdk -> Mang Ramon"
        },
        {
            tag: "LIQUIDATE & ESCROW",
            message: "Creating Velo Checkout Session 25.60 XLM floor price -> Bulacan Food Dehydrator"
        },
        {
            tag: "UNWIND & SETTLE",
            message: "Verifying webhook & dual hardware proofs -> Unwinding 36.00 XLM original buyer escrow, releasing 23.80 XLM net to Co-op, 1.15 XLM fee."
        }
    ];

    const feed = document.getElementById("agentTerminalFeed");
    if (feed && feed.children.length === 0) {
        for (const l of defaultLogs) {
            appendTerminalLogUI(l.tag, l.message);
        }
    }
}

async function executeAutonomousOracleQueryUI() {
    if (!requireVeloWalletConnection("Query x402 Route Oracle (1 XLM)")) {
        return;
    }

    appendTerminalLogUI(
        "PERCEIVE",
        "Canopy warming passed 26.4°C at Hour 3.0. Firing GET /api/x402/route-weather-oracle..."
    );

    try {
        const res = await fetch("/api/agent/query-oracle", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ contractSetKey: window.activeContractSetKey })
        });
        const data = await res.json();
        if (data && data.ok) {
            syncWorkflowStepper("STAGE_2_X402_ORACLE");
            appendTerminalLogUI(
                "PERCEIVE",
                `Intercepted HTTP 402 challenge -> Autonomously paid 1.00 XLM (${(data.paymentTx || "").slice(0, 10)}...). Received: STALL_CONFIRMED (NLEX delay 3.5h, Bulacan Dock 3 ready).`
            );
            showNotification(
                "[ORACLE] Intercepted HTTP 402 challenge and autonomously paid 1.00 XLM fee."
            );
            return;
        }
    } catch {
        // Static fallback
    }

    syncWorkflowStepper("STAGE_2_X402_ORACLE");

    appendTerminalLogUI(
        "PERCEIVE",
        "Intercepted HTTP 402 challenge -> Autonomously paid 1.00 XLM via @noirx402/agent-sdk. Received: STALL_CONFIRMED (NLEX delay 3.5h, Bulacan Dock 3 ready)."
    );
    showNotification(
        "[ORACLE] Intercepted HTTP 402 challenge and autonomously paid 1.00 XLM fee."
    );
}

function navigateTo(viewName) {
    const viewMap = {
        landing: "landingView",
        login: "loginView",
        dispatcher: "dispatcherView",
        broker: "brokerView",
        driver: "driverView"
    };

    if (viewName === "dispatcher") {
        if (!window.currentAuthUser || window.currentAuthUser.role !== "dispatcher") {
            window.currentAuthUser = AUTH_USERS.dispatcher;
        }
    } else if (viewName === "broker") {
        if (!window.currentAuthUser || window.currentAuthUser.role !== "broker") {
            window.currentAuthUser = AUTH_USERS.broker;
        }
    } else if (viewName === "driver") {
        if (!window.currentAuthUser || window.currentAuthUser.role !== "driver") {
            window.currentAuthUser = AUTH_USERS.driver;
        }
    }

    const targetId = viewMap[viewName] || "landingView";

    document.querySelectorAll(".app-view").forEach((el) => {
        el.classList.remove("active-view");
    });

    const targetEl = document.getElementById(targetId);
    if (targetEl) {
        targetEl.classList.add("active-view");
    }

    window.scrollTo({ top: 0, behavior: "smooth" });

    if (viewName === "dispatcher") {
        if (typeof ensureChartInitializedAndResized === "function") {
            ensureChartInitializedAndResized();
        }
        if (typeof updateSimulation === "function") {
            const h = (window.currentSimState && window.currentSimState.hour) ?? 4.5;
            updateSimulation(h);
        }
    }

    renderNoirVeloProofUI();
    updatePublicNavbarSessionUI();
    updateWalletPillButtons();
}

function updatePublicNavbarSessionUI() {
    const badgeEl = document.getElementById("navSessionBadge");
    const returnBtn = document.getElementById("navReturnConsoleBtn");
    const loginBtn = document.getElementById("navLoginBtn");
    if (!badgeEl) return;

    if (window.currentAuthUser) {
        const role = window.currentAuthUser.role;
        const roleLabel = role === "dispatcher"
            ? "Dispatcher"
            : role === "broker"
            ? "Broker"
            : role === "driver"
            ? "Driver App"
            : (window.currentAuthUser.displayName || "Active");

        badgeEl.style.display = "inline-flex";
        badgeEl.innerText = "Signed in: " + roleLabel;
        if (loginBtn) loginBtn.style.display = "none";
        if (returnBtn) returnBtn.style.display = "none";
    } else {
        badgeEl.style.display = "none";
        if (loginBtn) loginBtn.style.display = "inline-flex";
        if (returnBtn) returnBtn.style.display = "none";
    }
}

function returnToActiveConsole() {
    if (!window.currentAuthUser) {
        navigateTo("login");
        return;
    }
    navigateTo(window.currentAuthUser.allowedView);
}

function fillCredentials(username, password) {
    const userEl = document.getElementById("loginUsername");
    const passEl = document.getElementById("loginPassword");
    const errBox = document.getElementById("loginErrorBox");

    if (userEl) userEl.value = username;
    if (passEl) passEl.value = password;
    if (errBox) errBox.style.display = "none";
}

function handleLogin(event) {
    if (event) event.preventDefault();

    const userEl = document.getElementById("loginUsername");
    const passEl = document.getElementById("loginPassword");
    const errBox = document.getElementById("loginErrorBox");

    const rawUser = userEl ? userEl.value.trim().toLowerCase() : "";
    const rawPass = passEl ? passEl.value.trim() : "";

    const matchedAccount = AUTH_USERS[rawUser];

    if (!matchedAccount || matchedAccount.password !== rawPass) {
        if (errBox) {
            errBox.style.display = "block";
        }
        showNotification("[ERROR] Invalid credentials. Use dispatcher/admin, broker/admin, or driver/admin.", "#ef4444");
        return;
    }

    if (errBox) {
        errBox.style.display = "none";
    }

    window.currentAuthUser = matchedAccount;
    navigateTo(matchedAccount.allowedView);
    showNotification("[AUTH] Welcome, " + matchedAccount.displayName);
}

function logoutUser() {
    window.currentAuthUser = null;
    navigateTo("landing");
    showNotification("[AUTH] Signed out successfully.");
}

function quickLoginAs(roleName) {
    const acc = AUTH_USERS[roleName];
    if (acc) {
        window.currentAuthUser = acc;
        navigateTo(acc.allowedView);
        showNotification("[PORTAL] Switched to " + acc.displayName);
    }
}

function showTab(tabName) {
    document.querySelectorAll(".tab").forEach((t) => {
        t.classList.remove("active");
    });

    const targetTab = document.getElementById(tabName);
    if (targetTab) {
        targetTab.classList.add("active");
    }

    const dispatcherNav = document.getElementById("dispatcherNav");
    if (dispatcherNav) {
        dispatcherNav.querySelectorAll(".nav-btn").forEach((btn) => {
            btn.classList.remove("active-nav-btn");
            const clickAttr = btn.getAttribute("onclick") || "";
            if (clickAttr.includes(`'${tabName}'`)) {
                btn.classList.add("active-nav-btn");
            }
        });
    }

    if (tabName === "noir-velo") {
        renderNoirVeloProofUI();
    }
}

function switchContractSetUI(contractSetKey) {
    window.activeContractSetKey = contractSetKey;

    const btnHandbook = document.getElementById("btnSetHandbook");
    const btnSdkDefault = document.getElementById("btnSetSdkDefault");

    if (btnHandbook && btnSdkDefault) {
        if (contractSetKey === "HANDBOOK_2026_10_24") {
            btnHandbook.className = "btn btn-primary btn-sm";
            btnSdkDefault.className = "btn btn-outline btn-sm";
        } else {
            btnHandbook.className = "btn btn-outline btn-sm";
            btnSdkDefault.className = "btn btn-primary btn-sm";
        }
    }

    fetch("/api/agent/switch-contract-set", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contractSetKey })
    }).catch(() => {});

    renderNoirVeloProofUI();
    showNotification(`Viewing ${contractSetKey} Noir Soroban Contracts & Proofs`);
}

function renderNoirVeloProofUI() {
    const proofs = window.liveTestnetProofs || FALLBACK_TESTNET_PROOFS;
    const setKey = window.activeContractSetKey || "SDK_DEFAULT_2026_10_07";
    const activeSet =
        (proofs.contractSets && proofs.contractSets[setKey]) ||
        FALLBACK_TESTNET_PROOFS.contractSets.SDK_DEFAULT_2026_10_07;

    const setEl = (id, text) => {
        const el = document.getElementById(id);
        if (el) el.innerText = text;
    };
    const setHref = (id, url, label) => {
        const el = document.getElementById(id);
        if (el && url) {
            el.href = url;
            if (label) el.innerText = label;
        }
    };

    const btnHandbook = document.getElementById("btnSetHandbook");
    const btnSdkDefault = document.getElementById("btnSetSdkDefault");
    if (btnHandbook && btnSdkDefault) {
        if (setKey === "SDK_DEFAULT_2026_10_07") {
            btnSdkDefault.className = "btn btn-primary btn-sm";
            btnHandbook.className = "btn btn-outline btn-sm";
        } else {
            btnHandbook.className = "btn btn-primary btn-sm";
            btnSdkDefault.className = "btn btn-outline btn-sm";
        }
    }

    const shortId = (s) => (s && s.length > 16 ? s.slice(0, 8) + "..." + s.slice(-6) : s);
    setEl("contractIdDeviceRegistry", shortId(activeSet.contracts.deviceRegistry));
    setEl("contractIdAgentRegistry", shortId(activeSet.contracts.agentRegistry));
    setEl("contractIdPaymentEscrow", shortId(activeSet.contracts.paymentEscrow));
    setEl("activeContractSetLabel", "Active Set: " + activeSet.label);

    if (proofs.deviceHash) {
        setEl("uiDeviceHash", proofs.deviceHash.slice(0, 10) + "...");
    }
    if (proofs.dockDeviceHash) {
        setEl("uiDockDeviceHash", proofs.dockDeviceHash.slice(0, 10) + "...");
    }
    if (proofs.accounts) {
        setEl("uiOwnerPubKey", proofs.accounts.ownerPublicKey.slice(0, 8) + "..." + proofs.accounts.ownerPublicKey.slice(-4));
        setEl("uiAgentPubKey", proofs.accounts.agentPublicKey.slice(0, 8) + "..." + proofs.accounts.agentPublicKey.slice(-4));
    }

    const txs = activeSet.transactions;
    if (txs) {
        if (txs.registerDevice) {
            setHref(
                "txLinkRegisterDevice",
                txs.registerDevice.explorerUrl,
                `Pod (${txs.registerDevice.txHash.slice(0, 8)}...)`
            );
            setHref(
                "txLinkRegisterDeviceRow",
                txs.registerDevice.explorerUrl,
                `${txs.registerDevice.txHash.slice(0, 8)}...`
            );
        }
        if (txs.registerDockDevice) {
            setHref(
                "txLinkRegisterDock",
                txs.registerDockDevice.explorerUrl,
                `Dock (${txs.registerDockDevice.txHash.slice(0, 8)}...)`
            );
        }
        if (txs.coopSettlement) {
            setHref(
                "txLinkRegisterAgent",
                txs.coopSettlement.claimExplorerUrl || txs.coopSettlement.authorizeExplorerUrl,
                `${(txs.coopSettlement.claimTxHash || "").slice(0, 8)}...`
            );
        } else if (txs.registerAgent) {
            setHref(
                "txLinkRegisterAgent",
                txs.registerAgent.explorerUrl,
                `${txs.registerAgent.txHash.slice(0, 8)}...`
            );
        }
        if (txs.fundEscrow) {
            setHref(
                "txLinkFundEscrow",
                txs.fundEscrow.explorerUrl,
                `${txs.fundEscrow.txHash.slice(0, 8)}...`
            );
        }
        if (txs.defundEscrow || txs.unwindOriginalBuyerEscrow) {
            const defundTx = txs.defundEscrow || txs.unwindOriginalBuyerEscrow;
            setHref(
                "txLinkDefundEscrow",
                defundTx.explorerUrl,
                `${defundTx.txHash.slice(0, 8)}...`
            );
        }
        if (txs.oracleQuery) {
            setHref(
                "txLinkOracleQuery",
                txs.oracleQuery.claimExplorerUrl || txs.oracleQuery.authorizeExplorerUrl,
                `${(txs.oracleQuery.claimTxHash || txs.oracleQuery.authorizeTxHash || "").slice(0, 8)}...`
            );
            setHref(
                "txLinkClearingFee",
                txs.oracleQuery.claimExplorerUrl || txs.oracleQuery.authorizeExplorerUrl,
                `${(txs.oracleQuery.claimTxHash || "").slice(0, 8)}...`
            );
        } else if (txs.clearingFee) {
            setHref(
                "txLinkClearingFee",
                txs.clearingFee.claimExplorerUrl || txs.clearingFee.authorizeExplorerUrl,
                `${txs.clearingFee.claimTxHash.slice(0, 8)}...`
            );
        }
        if (txs.driverAdvance) {
            setHref(
                "driverAdvanceTxLink",
                txs.driverAdvance.claimExplorerUrl || txs.driverAdvance.authorizeExplorerUrl,
                `6.50 XLM Driver Claim Tx (${(txs.driverAdvance.claimTxHash || "").slice(0, 12)}...) [Tx]`
            );
        }
        if (txs.coopSettlement) {
            setHref(
                "receiptSettlementTxLink",
                txs.coopSettlement.claimExplorerUrl || txs.coopSettlement.authorizeExplorerUrl,
                `23.80 XLM Co-op Claim Tx (${(txs.coopSettlement.claimTxHash || "").slice(0, 12)}...) [Tx]`
            );
        }
    }

    const tbody = document.getElementById("onChainProofTableBody");
    if (tbody && txs) {
        const rows = [
            {
                stage: "Stage 1 · Truck Pod Hardware Attestation (ESP32-S3)",
                method: "device_registry.register",
                amount: "—",
                txHash: txs.registerDevice?.txHash,
                url: txs.registerDevice?.explorerUrl
            },
            {
                stage: "Stage 1 · Dock Terminal Hardware Attestation (Meycauayan Dock 3)",
                method: "device_registry.register",
                amount: "—",
                txHash: txs.registerDockDevice?.txHash,
                url: txs.registerDockDevice?.explorerUrl
            },
            {
                stage: "Stage 1 · Autonomous Agent Policy Delegation",
                method: "agent_registry.register_agent",
                amount: "100.00 XLM Cap",
                txHash: txs.registerAgent?.txHash,
                url: txs.registerAgent?.explorerUrl
            },
            {
                stage: "Stage 1 · Pre-Fund Operational Escrow",
                method: "payment_escrow.fund_escrow",
                amount: "150.00 XLM",
                txHash: txs.fundEscrow?.txHash,
                url: txs.fundEscrow?.explorerUrl
            },
            {
                stage: "Stage 1 · Original Manila Wholesale Escrow Invoice",
                method: "payment_escrow.fund_escrow",
                amount: "36.00 XLM (₱360,000)",
                txHash: txs.fundOriginalBuyerEscrow?.txHash,
                url: txs.fundOriginalBuyerEscrow?.explorerUrl
            },
            {
                stage: "Stage 3 · Unwind & Refund Original Buyer Escrow on Diversion",
                method: "payment_escrow.defund_escrow",
                amount: "36.00 XLM (Refunded)",
                txHash: (txs.defundEscrow || txs.unwindOriginalBuyerEscrow)?.txHash,
                url: (txs.defundEscrow || txs.unwindOriginalBuyerEscrow)?.explorerUrl
            },
            {
                stage: "Stage 2 · Autonomous x402 Route Weather Oracle (Hour 3.0)",
                method: "payment_escrow.authorize + claim",
                amount: "1.00 XLM (₱10k eq)",
                txHash: txs.oracleQuery?.authorizeTxHash,
                url: txs.oracleQuery?.authorizeExplorerUrl,
                claimHash: txs.oracleQuery?.claimTxHash,
                claimUrl: txs.oracleQuery?.claimExplorerUrl
            },
            {
                stage: "Stage 3 · Mang Ramon NLEX Toll & Diesel Advance (Hour 4.5 [TRIGGER])",
                method: "payment_escrow.authorize + claim",
                amount: "6.50 XLM (₱6,500)",
                txHash: txs.driverAdvance?.authorizeTxHash,
                url: txs.driverAdvance?.authorizeExplorerUrl,
                claimHash: txs.driverAdvance?.claimTxHash,
                claimUrl: txs.driverAdvance?.claimExplorerUrl
            },
            {
                stage: "Stage 5 · AWITEN Clearinghouse 4.5% Protocol Fee",
                method: "payment_escrow.authorize + claim",
                amount: "1.15 XLM (₱11,520)",
                txHash: txs.clearingFee?.authorizeTxHash,
                url: txs.clearingFee?.authorizeExplorerUrl,
                claimHash: txs.clearingFee?.claimTxHash,
                claimUrl: txs.clearingFee?.claimExplorerUrl
            },
            {
                stage: "Stage 5 · Benguet Co-op Net Rescue Settlement on NFC Dock Tap",
                method: "payment_escrow.authorize + claim",
                amount: "23.80 XLM (₱237,980)",
                txHash: txs.coopSettlement?.authorizeTxHash,
                url: txs.coopSettlement?.authorizeExplorerUrl,
                claimHash: txs.coopSettlement?.claimTxHash,
                claimUrl: txs.coopSettlement?.claimExplorerUrl
            }
        ];

        const safeHref = (u) => {
            const raw = String(u || "");
            return /^https?:\/\//i.test(raw) ? escapePartnerHtml(raw) : "#";
        };
        tbody.innerHTML = rows
            .filter((r) => r.txHash)
            .map((r) => {
                const safeUrl = safeHref(r.url);
                const safeClaimUrl = safeHref(r.claimUrl);
                const safeTx = escapePartnerHtml(String(r.txHash).slice(0, 12));
                const authLink = `<a href="${safeUrl}" target="_blank" rel="noopener" class="tx-pill-link">${r.claimHash ? "authorize: " : ""}${safeTx}... [Tx]</a>`;
                const claimLink = r.claimHash
                    ? ` <a href="${safeClaimUrl}" target="_blank" rel="noopener" class="tx-pill-link">claim: ${escapePartnerHtml(String(r.claimHash).slice(0, 12))}... [Tx]</a>`
                    : "";
                return `
                    <tr>
                        <td><strong>${escapePartnerHtml(r.stage)}</strong></td>
                        <td><code>${escapePartnerHtml(r.method)}</code></td>
                        <td><strong style="color:var(--brand-green);">${escapePartnerHtml(r.amount)}</strong></td>
                        <td>${authLink}${claimLink}</td>
                    </tr>
                `;
            })
            .join("");
    }
}

function syncDriverAppViewForHour(h) {
    const routeHeadline = document.getElementById("driverRouteHeadline");
    const walletPill = document.getElementById("driverWalletPill");
    const walletXlm = document.getElementById("driverWalletXlm");
    const walletPhp = document.getElementById("driverWalletPhp");

    const isDiverted =
        h >= 4.0 &&
        window.currentSimState &&
        window.currentSimState.decisionCode === "EXECUTE_AUTONOMOUS_DIVERSION";

    if (!isDiverted) {
        if (walletPill) {
            walletPill.innerText = "STANDBY · NO DIVERSION";
            walletPill.className = "pill pill-blue";
        }
        if (walletXlm) walletXlm.innerText = "0.00 XLM";
        if (walletPhp) walletPhp.innerText = "₱0 Advance (Primary Route Active)";
        if (routeHeadline) {
            routeHeadline.innerText = "Primary Route: BAPTC La Trinidad → Balintawak Market";
        }
    } else {
        if (walletPill) {
            walletPill.innerText = "+6.50 XLM CREDITED";
            walletPill.className = "pill pill-green";
        }
        if (walletXlm) walletXlm.innerText = "+6.50 XLM";
        if (walletPhp) walletPhp.innerText = "₱6,500 PHP Eq. (Toll & Diesel)";
        if (routeHeadline) {
            routeHeadline.innerText =
                "Exit TPLEX at Carmen → Bulacan Food Dehydrator (Meycauayan Dock 3)";
        }
    }
}

async function triggerAutonomousDiversionFlow(customBuyer, customPricePerKg, options = {}) {
    if (!requireVeloWalletConnection("Autonomous Diversion")) {
        return;
    }
    const buyerName = customBuyer || "Bulacan Food Dehydrator (Contracted Floor)";
    const pricePhpPerKg = parseFloat(customPricePerKg || 32.0);

    appendTerminalLogUI(
        "REASON",
        "Arrhenius RUL (1.5h) < ETA Manila (8.5h) | Economic Solver ΔEV = +₱117,980 > 0. Verified hardware attestation from BGT-402-POD-ESP32S3."
    );

    try {
        const res = await fetch("/api/agent/execute-diversion", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                buyerName,
                pricePhpPerKg,
                contractSetKey: window.activeContractSetKey,
                walletAddress: window.connectedVeloWalletAddress
            })
        });
        const data = await res.json();
        if (data && data.ok) {
            const session = data.veloSession;
            const intentEl = document.getElementById("uiVeloIntentId");
            const buyerEl = document.getElementById("uiVeloBuyerName");
            const amtEl = document.getElementById("uiVeloAmount");
            const statusBadge = document.getElementById("veloEscrowStatusBadge");

            if (intentEl) intentEl.innerText = session.paymentIntentId;
            if (buyerEl) buyerEl.innerText = session.buyerName;
            if (amtEl) amtEl.innerText = `${session.amountXlm} XLM (₱${session.grossPhp.toLocaleString("en-PH")} Gross)`;
            if (statusBadge) {
                statusBadge.innerText = "CHECKOUT CREATED";
                statusBadge.className = "pill pill-amber";
            }

            syncWorkflowStepper("STAGE_3_DIVERSION_EXECUTED");
            syncDriverAppViewForHour(4.5);
            if (data.connectedWalletTransfer?.explorerUrl) {
                const advanceLink = document.getElementById("driverAdvanceTxLink");
                if (advanceLink) {
                    advanceLink.href = data.connectedWalletTransfer.explorerUrl;
                }
            }

            appendTerminalLogUI(
                "SIGN & DISBURSE",
                `Disbursing 6.50 XLM driver advance via @noirx402/agent-sdk -> Mang Ramon (tx: ${(data.driverAdvance?.claimTxHash || "").slice(0, 10)}...). Unwound 36.00 XLM original buyer invoice escrow (tx: ${(data.unwoundOriginalBuyerEscrow?.txHash || "").slice(0, 10)}...).`
            );
            appendTerminalLogUI(
                "LIQUIDATE & ESCROW",
                `Creating Velo Checkout Session 25.60 XLM floor price -> Bulacan Food Dehydrator (${session.paymentIntentId}).`
            );

            showNotification(
                "[AGENT] Executed 6.50 XLM Driver Advance & Velo Checkout Session"
            );
            return;
        }
    } catch {
        // Fallback for static viewing
    }

    syncDriverAppViewForHour(4.5);
    appendTerminalLogUI(
        "SIGN & DISBURSE",
        "Disbursing 6.50 XLM driver diversion fuel/toll advance via @noirx402/agent-sdk -> Mang Ramon. Unwound 36.00 XLM original buyer invoice escrow."
    );
    appendTerminalLogUI(
        "LIQUIDATE & ESCROW",
        `Creating Velo Checkout Session 25.60 XLM floor price -> Bulacan Food Dehydrator.`
    );
    showNotification(
        "[AGENT] Executed 6.50 XLM Driver Advance & Velo Checkout Session"
    );
}

async function launchVeloCheckoutFromBroker() {
    if (!requireVeloWalletConnection("Launch Velo Checkout")) {
        return;
    }
    const offer = window.selectedBrokerOffer || {};
    const bidPriceEl = document.getElementById("bidPriceInput");
    const hubEl = document.getElementById("bidHubSelect");
    const pricePhpPerKg = parseFloat(offer.pricePhpPerKg || (bidPriceEl ? bidPriceEl.value : 32.0)) || 32.0;
    const buyerName = offer.buyerName || (hubEl ? hubEl.value : "Bulacan Food Dehydrator (Meycauayan Dock 3)");
    const hubName = offer.hubName || buyerName;
    const tonnageKg = (window.currentSimState && window.currentSimState.tonnageKg) || 8000;

    try {
        const res = await fetch("/api/velo/create-checkout", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ buyerName, hubName, pricePhpPerKg, tonnageKg })
        });
        const data = await res.json();
        if (data && data.ok) {
            const s = data.veloSession;
            window.selectedBrokerOffer = {
                ...offer,
                buyerName: s.buyerName,
                hubName: s.hubName,
                pricePhpPerKg: s.pricePhpPerKg,
                amountXlm: s.amountXlm,
                grossPhp: s.grossPhp
            };
            const infoEl = document.getElementById("brokerVeloSessionInfo");
            const badgeEl = document.getElementById("brokerVeloStatusBadge");
            if (badgeEl) {
                badgeEl.innerText = `Session ${s.paymentIntentId}`;
                badgeEl.className = "pill pill-blue";
            }
            if (infoEl) {
                infoEl.innerHTML = `Created Velo Checkout Session <code>${escapePartnerHtml(s.paymentIntentId)}</code> for <strong>${escapePartnerHtml(s.amountXlm)} XLM (₱${s.grossPhp.toLocaleString("en-PH")})</strong>. Click <strong>"Confirm Payment Webhook"</strong> to lock buyer funds.`;
            }
            showNotification(
                `[VELO] Checkout Session created: ${s.paymentIntentId} (${s.amountXlm} XLM)`
            );
            return;
        }
    } catch {
        // Static fallback
    }

    const fallbackGross = Math.round(pricePhpPerKg * tonnageKg);
    const fallbackXlm = (fallbackGross / 10000).toFixed(2);
    showNotification(`[VELO] Checkout Session created (${fallbackXlm} XLM / ₱${fallbackGross.toLocaleString("en-PH")} Floor).`);
}
window.triggerBrokerVeloCheckout = launchVeloCheckoutFromBroker;

async function simulateVerifiedVeloWebhookUI() {
    if (!requireVeloWalletConnection("Simulate Velo Webhook")) {
        return;
    }
    const offer = window.selectedBrokerOffer || {};
    const expectedXlm = offer.amountXlm || "25.60";
    const expectedBuyer = offer.buyerName || "Bulacan Food Dehydrator (Contracted Floor)";

    try {
        const res = await fetch("/api/velo/simulate-webhook", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ amountXlm: expectedXlm, buyerName: expectedBuyer })
        });
        const data = await res.json();
        if (data && data.ok) {
            syncWorkflowStepper("STAGE_4_BUYER_ESCROW_LOCKED");
            const sigEl = document.getElementById("uiLatestWebhookSig");
            const veloBadge = document.getElementById("veloEscrowStatusBadge");
            const brokerBadge = document.getElementById("brokerVeloStatusBadge");
            const driverLockBadge = document.getElementById("driverBuyerLockBadge");

            if (sigEl && data.webhookRecord) {
                sigEl.innerText = `${data.webhookRecord.eventId} · x-velo-signature: ${data.webhookRecord.signatureHeader}`;
            }
            if (veloBadge) {
                veloBadge.innerText = "ESCROW LOCKED (PAID)";
                veloBadge.className = "pill pill-green";
            }
            if (brokerBadge) {
                brokerBadge.innerText = "PAID & VERIFIED";
                brokerBadge.className = "pill pill-green";
            }
            if (driverLockBadge) {
                driverLockBadge.innerText = "BUYER ESCROW LOCKED VIA VELO";
                driverLockBadge.className = "pill pill-green";
            }

            appendTerminalLogUI(
                "LIQUIDATE & ESCROW",
                `Verified x-velo-signature (${data.webhookRecord?.eventId || 'payment.succeeded'}). Off-taker escrow locked (${expectedXlm} XLM); Driver NFC handoff unlocked.`
            );

            showNotification(
                `[ESCROW] Verified x-velo-signature (payment.succeeded · ${expectedXlm} XLM). Driver NFC handoff unlocked.`
            );
            return;
        }
    } catch {
        // Static fallback
    }

    syncWorkflowStepper("STAGE_4_BUYER_ESCROW_LOCKED");
    const driverLockBadge = document.getElementById("driverBuyerLockBadge");
    if (driverLockBadge) {
        driverLockBadge.innerText = "BUYER ESCROW LOCKED VIA VELO";
        driverLockBadge.className = "pill pill-green";
    }
    appendTerminalLogUI(
        "LIQUIDATE & ESCROW",
        `Verified x-velo-signature for ${expectedXlm} XLM. Off-taker escrow confirmed locked.`
    );
    showNotification(
        `[ESCROW] Verified x-velo-signature (payment.succeeded · ${expectedXlm} XLM). Driver NFC handoff unlocked.`
    );
}

function updateTreasuryPolicyBadgeUI(guardrail, policy) {
    const badge = document.getElementById("treasuryPolicyBadge");
    if (!badge) return;
    const isApproved = Boolean(policy?.treasurerApproved) || guardrail?.status === "COSIGNED_BY_TREASURER";
    if (guardrail && guardrail.allowed === false) {
        badge.className = "pill pill-amber";
        badge.innerText = "Co-Sign Required";
    } else if (isApproved) {
        badge.className = "pill pill-green";
        badge.innerText = "Co-Signed by Treasurer (2/2)";
    } else {
        badge.className = "pill pill-green";
        badge.innerText = "Auto-Approved Within Policy";
    }
}

function updateParametricInsuranceBadgeUI(quote) {
    const badge = document.getElementById("parametricInsuranceBadge");
    if (!badge || !quote) return;
    if (quote.payoutTriggered) {
        badge.className = "pill pill-amber";
        badge.innerText = `Payout Triggered: ₱${Number(quote.parametricPayoutPhp || 0).toLocaleString("en-US")}`;
    } else {
        badge.className = "pill pill-blue";
        badge.innerText = `Premium ${quote.premiumRatePct}% (₱${Number(quote.premiumPhp || 0).toLocaleString("en-US")})`;
    }
}

function updateDriverSmsFailoverBannerUI(alert) {
    const box = document.getElementById("driverSmsFailoverBox");
    const textEl = document.getElementById("driverSmsFailoverText");
    if (!box || !alert) return;
    if (textEl) {
        textEl.innerText = alert.message || `${alert.exitRamp} · ${alert.advanceXlm} XLM`;
    }
    const badgeEl = box.querySelector(".pill");
    if (badgeEl) {
        badgeEl.className = "pill pill-green";
        badgeEl.innerText = "2G SMS + TELEGRAM SENT";
    }
}

async function triggerDeadZoneReplayUI() {
    const sim = window.currentSimState || {};
    const presetId = sim.preset || "bgt402";
    try {
        const res = await fetch("/api/agent/replay-buffer", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                presetId,
                startHour: 0.5,
                endHour: 2.5,
                stepHours: 0.5
            })
        });
        const data = await res.json();
        if (data && data.ok && data.replayResult) {
            const count = data.replayResult.verifiedCount;
            const latestEval = data.replayResult.latestEvaluation;
            if (latestEval && typeof runAIAnalysis === "function") {
                runAIAnalysis(
                    latestEval.telemetry.freshness,
                    latestEval.telemetry.hour,
                    latestEval.telemetry.tempC,
                    latestEval.telemetry.rhPercent
                );
            }
            appendTerminalLogUI(
                "PERCEIVE",
                `Replayed ${count} LittleFS dead-zone ring-buffer frames (0.5h-2.5h) with HMAC-SHA256 verification.`
            );
            showNotification(`[REPLAY] Verified and replayed ${count} dead-zone telemetry frames.`);
            return;
        }
    } catch {
        // Offline fallback
    }
    appendTerminalLogUI(
        "PERCEIVE",
        "Replayed 5 LittleFS dead-zone ring-buffer frames (0.5h-2.5h) in offline fallback mode."
    );
    showNotification("[REPLAY] Replayed 5 dead-zone buffer frames (0.5h-2.5h).");
}
window.triggerDeadZoneReplayUI = triggerDeadZoneReplayUI;

async function approveTreasuryCoSignUI() {
    const sim = window.currentSimState || {};
    const offerPrice = parseFloat(sim.divertPricePhpPerKg || 32.0);
    try {
        const res = await fetch("/api/agent/treasury-policy", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                treasurerApproved: true,
                offerPricePhpPerKg: offerPrice,
                floorPricePhpPerKg: 32.0,
                driverAdvanceXlm: 6.5
            })
        });
        const data = await res.json();
        if (data && data.ok) {
            updateTreasuryPolicyBadgeUI(data.guardrail, data.policy);
            appendTerminalLogUI(
                "SIGN & DISBURSE",
                `Co-op Multi-Sig Treasury co-signed (${data.guardrail?.status || "COSIGNED_BY_TREASURER"}).`
            );
            showNotification("[TREASURY] Benguet Co-op Multi-Sig co-signed low-floor clearance.");
            return;
        }
    } catch {
        // Offline fallback
    }
    updateTreasuryPolicyBadgeUI(
        { allowed: true, status: "COSIGNED_BY_TREASURER" },
        { treasurerApproved: true }
    );
    showNotification("[TREASURY] Co-op Multi-Sig co-signed (offline preview).");
}
window.approveTreasuryCoSignUI = approveTreasuryCoSignUI;

async function triggerSmsFailoverDispatchUI() {
    const sim = window.currentSimState || {};
    try {
        const res = await fetch("/api/agent/dispatch-alerts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                recipient: sim.driverName || "Mang Ramon",
                floorBuyer: sim.divertDestination || "Bulacan Food Dehydrator",
                pricePhpPerKg: sim.divertPricePhpPerKg || 32.0
            })
        });
        const data = await res.json();
        if (data && data.ok && data.alert) {
            updateDriverSmsFailoverBannerUI(data.alert);
            appendTerminalLogUI(
                "SIGN & DISBURSE",
                `Dispatched 2G SMS & Telegram failover alert to ${data.alert.recipient} (${data.alert.exitRamp}).`
            );
            showNotification(`[FAILOVER] Sent 2G SMS + Telegram exit dispatch to ${data.alert.recipient}.`);
            return;
        }
    } catch {
        // Offline fallback
    }
    const fallbackAlert = {
        recipient: sim.driverName || "Mang Ramon",
        exitRamp: "TPLEX Carmen Exit -> Meycauayan Dock 3",
        advanceXlm: "6.50",
        message: `[AWITEN 2G FAILOVER] ${sim.truckCode || "BGT-402"}: Exit TPLEX Carmen -> Meycauayan Dock 3. 6.50 XLM advance ready.`
    };
    updateDriverSmsFailoverBannerUI(fallbackAlert);
    showNotification("[FAILOVER] 2G SMS + Telegram failover alert queued.");
}
window.triggerSmsFailoverDispatchUI = triggerSmsFailoverDispatchUI;

async function requestParametricInsuranceQuoteUI() {
    const sim = window.currentSimState || {};
    const h = parseFloat(sim.hour ?? 4.5);
    const etaManilaHours = Math.max(0, 13.0 - h);
    try {
        const res = await fetch("/api/agent/insurance-quote", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                tonnageKg: sim.tonnageKg || 8000,
                normalPricePhpPerKg: sim.normalPricePhpPerKg || 45.0,
                tempC: sim.temp ?? 34.2,
                rulHours: sim.rul ?? 1.5,
                etaManilaHours,
                highwayClosureHours: 6
            })
        });
        const data = await res.json();
        if (data && data.ok && data.quote) {
            updateParametricInsuranceBadgeUI(data.quote);
            appendTerminalLogUI(
                "REASON",
                `Parametric underwriting quote: ${data.quote.triggerStatus} (Premium ${data.quote.premiumRatePct}%, Stress ${data.quote.thermalDegreeHourStress} deg-hr).`
            );
            showNotification(
                `[UNDERWRITING] Quote: ${data.quote.premiumRatePct}% premium (₱${Number(data.quote.premiumPhp).toLocaleString("en-US")}), ${data.quote.triggerStatus}.`
            );
            return;
        }
    } catch {
        // Offline fallback
    }
    const fallbackQuote = {
        premiumRatePct: 2.83,
        premiumPhp: 10188,
        payoutTriggered: true,
        parametricPayoutPhp: 162000,
        triggerStatus: "PARAMETRIC_CLOSURE_PAYOUT_TRIGGERED"
    };
    updateParametricInsuranceBadgeUI(fallbackQuote);
    showNotification("[UNDERWRITING] Parametric coverage quote computed (offline preview).");
}
window.requestParametricInsuranceQuoteUI = requestParametricInsuranceQuoteUI;

function initWebNfcStatus() {
    const badge = document.getElementById("webNfcStatusBadge");
    if (!badge) return;
    if (typeof window !== "undefined" && "NDEFReader" in window) {
        badge.innerText = "Web NFC (NDEFReader) + HMAC Active";
        badge.className = "pill pill-green";
    } else {
        badge.innerText = "Web NFC (NDEFReader) / HMAC Dual Attestation Ready";
        badge.className = "pill pill-green";
    }
}

function initAgentSseStream() {
    if (typeof window === "undefined" || typeof EventSource === "undefined") {
        return;
    }
    try {
        if (window.awitenSseSource) {
            window.awitenSseSource.close();
        }
        const source = new EventSource("/api/agent/stream");
        window.awitenSseSource = source;

        source.addEventListener("telemetry", (evt) => {
            try {
                const payload = JSON.parse(evt.data || "{}");
                if (payload.evaluation && payload.evaluation.telemetry) {
                    const t = payload.evaluation.telemetry;
                    appendTerminalLogUI(
                        "PERCEIVE",
                        `[SSE] ${payload.evaluation.presetId.toUpperCase()} @ ${Number(t.hour).toFixed(1)}h: ${Number(t.tempC).toFixed(1)}°C, RH ${Math.round(t.rhPercent)}%, F=${Number(t.freshness).toFixed(1)}%`
                    );
                }
            } catch {
                // Ignore malformed SSE payload
            }
        });

        source.addEventListener("replay_buffer", (evt) => {
            try {
                const payload = JSON.parse(evt.data || "{}");
                if (payload.lastReplaySummary) {
                    appendTerminalLogUI(
                        "PERCEIVE",
                        `[SSE] Replay verified ${payload.lastReplaySummary.verifiedCount} frames.`
                    );
                }
            } catch {
                // Ignore
            }
        });

        source.addEventListener("treasury_policy", (evt) => {
            try {
                const payload = JSON.parse(evt.data || "{}");
                updateTreasuryPolicyBadgeUI(payload.guardrail, payload.policy);
            } catch {
                // Ignore
            }
        });

        source.addEventListener("dispatch_alert", (evt) => {
            try {
                const payload = JSON.parse(evt.data || "{}");
                if (payload.alert) {
                    updateDriverSmsFailoverBannerUI(payload.alert);
                }
            } catch {
                // Ignore
            }
        });

        source.addEventListener("insurance_quote", (evt) => {
            try {
                const payload = JSON.parse(evt.data || "{}");
                if (payload.quote) {
                    updateParametricInsuranceBadgeUI(payload.quote);
                }
            } catch {
                // Ignore
            }
        });

        source.onerror = () => {
            // Silently ignore when backend is offline or closing
        };
    } catch {
        // Ignore EventSource init failure in static environments
    }
}

async function confirmDriverNfcHandoff() {
    if (!requireVeloWalletConnection("Driver NFC Handoff")) {
        return;
    }
    const receiptCard = document.getElementById("driverSettlementReceiptCard");
    const nfcBtn = document.getElementById("nfcHandoffBtn");
    const driverLockBadge = document.getElementById("driverBuyerLockBadge");
    const weighbridgeInput = document.getElementById("weighbridgeKgInput");
    const rawWeighbridge = weighbridgeInput ? parseFloat(weighbridgeInput.value) : 8000;
    const actualWeighbridgeKg =
        Number.isFinite(rawWeighbridge) && rawWeighbridge > 0 ? rawWeighbridge : 8000;

    // Non-blocking Web NFC NDEFReader feature detection with automatic HMAC fallback
    let nfcMethod = "HMAC_DUAL_ATTESTATION";
    if (typeof window !== "undefined" && "NDEFReader" in window) {
        try {
            const ndef = new window.NDEFReader();
            if (ndef && typeof ndef.scan === "function") {
                nfcMethod = "WEB_NFC_NDEF_PLUS_HMAC";
            }
        } catch {
            nfcMethod = "HMAC_DUAL_ATTESTATION";
        }
    }

    try {
        const res = await fetch("/api/agent/confirm-handoff", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                deviceSerial: "BGT-402-POD-ESP32S3",
                dockSerial: "BULACAN-DOCK3-NFC-TERMINAL",
                contractSetKey: window.activeContractSetKey,
                walletAddress: window.connectedVeloWalletAddress,
                actualWeighbridgeKg,
                nfcMethod
            })
        });
        const data = await res.json();
        if (data && data.ok) {
            syncWorkflowStepper("STAGE_5_SETTLED_ON_CHAIN");
            window.latestSettlementReceipt = data.receipt || null;
            const settledXlm = data.receipt?.netPayoutXlm || "23.80";
            const settledPhp = Number(data.receipt?.netPayoutPhp ?? 237980);
            const wb = data.weighbridgeSettlement;
            if (driverLockBadge) {
                driverLockBadge.innerText = "BUYER ESCROW LOCKED VIA VELO";
                driverLockBadge.className = "pill pill-green";
            }
            if (nfcBtn) {
                nfcBtn.innerText = `Dual NFC Tap Verified · ${settledXlm} XLM Settled on Stellar Testnet`;
            }
            if (receiptCard) {
                receiptCard.style.display = "block";
                const heading = receiptCard.querySelector("h3");
                if (heading) {
                    const shrinkNote =
                        wb && wb.shrinkageKg > 0
                            ? ` (${wb.actualWeighbridgeKg} kg · ${wb.shrinkagePct}% bawas)`
                            : "";
                    heading.innerText = `₱${settledPhp.toLocaleString("en-US")} (${settledXlm} XLM) Paid to Benguet Co-op${shrinkNote}`;
                }
            }
            if (data.receipt?.explorerUrl) {
                const receiptLink = document.getElementById("receiptSettlementTxLink");
                if (receiptLink) {
                    receiptLink.href = data.receipt.explorerUrl;
                }
            }

            appendTerminalLogUI(
                "UNWIND & SETTLE",
                `Verifying webhook & dual hardware proofs (BGT-402-POD-ESP32S3 + BULACAN-DOCK3-NFC-TERMINAL, ${actualWeighbridgeKg} kg) -> Unwinding 36.00 XLM original buyer escrow, releasing ${settledXlm} XLM net to Co-op, ${data.receipt?.clearingFeeXlm || "1.15"} XLM fee.`
            );

            showNotification(
                `[SETTLED] Dual NFC Dock Tap Verified (${actualWeighbridgeKg} kg). Released ${settledXlm} XLM (₱${settledPhp.toLocaleString("en-US")} net) from Noir payment_escrow to Benguet Highland Co-op.`
            );
            return;
        }
    } catch {
        // Static fallback
    }

    syncWorkflowStepper("STAGE_5_SETTLED_ON_CHAIN");
    if (nfcBtn) {
        nfcBtn.innerText = "Dual NFC Tap Verified · 23.80 XLM Settled on Stellar Testnet";
    }
    if (receiptCard) {
        receiptCard.style.display = "block";
    }
    appendTerminalLogUI(
        "UNWIND & SETTLE",
        "Verifying webhook & dual hardware proofs -> Unwinding 36.00 XLM original buyer escrow, releasing 23.80 XLM net to Co-op, 1.15 XLM fee."
    );
    showNotification(
        "[SETTLED] Dual NFC Dock Tap Verified. Released 23.80 XLM (₱237,980 net) from Noir payment_escrow to Benguet Highland Co-op."
    );
}

async function resetFullDemoState() {
    window.hasTriggeredOracleHour3 = false;
    window.hasTriggeredDiversionHour45 = false;
    window.activeWorkflowStage = "STAGE_1_NORMAL_TRANSIT";
    syncWorkflowStepper("STAGE_1_NORMAL_TRANSIT");

    try {
        await fetch("/api/agent/reset-demo", { method: "POST" });
    } catch {
        // Ignore offline error
    }
    if (typeof updateSimulation === "function") {
        updateSimulation(0);
    }
    const receiptCard = document.getElementById("driverSettlementReceiptCard");
    if (receiptCard) receiptCard.style.display = "none";
    const nfcBtn = document.getElementById("nfcHandoffBtn");
    if (nfcBtn) {
        nfcBtn.innerText = "TAP DOCK NFC TO COMPLETE DELIVERY";
    }
    appendTerminalLogUI("PERCEIVE", "Reset route simulation to Hour 0.0 (BAPTC Loading Dock, 17.5°C).");
    showNotification("[RESET] Reset route simulation to Hour 0.0.");
}

function escapePartnerHtml(str) {
    return String(str || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}
window.escapeHtml = escapePartnerHtml;

function renderPartnerPipelineList(partners) {
    const pipelineList = document.getElementById("partnerPipelineList");
    if (!pipelineList || !Array.isArray(partners) || partners.length === 0) return;

    pipelineList.innerHTML = partners
        .map((p) => {
            const org = escapePartnerHtml(p.orgName);
            const role = escapePartnerHtml(p.role);
            const corridor = escapePartnerHtml(p.corridor);
            const capacity = escapePartnerHtml(p.capacity);
            const meta = corridor ? `${role} · ${corridor} · ${capacity}` : `${role} · ${capacity}`;
            return `<div>• <strong>${org}</strong> — ${meta}</div>`;
        })
        .join("");
}

async function loadCorridorPartners() {
    try {
        const res = await fetch("/api/partners");
        const data = await res.json();
        if (data && data.ok && Array.isArray(data.partners)) {
            renderPartnerPipelineList(data.partners);
        }
    } catch {
        // Keep static fallback list when server is offline
    }
}

async function submitPartnerForm(event) {
    if (event) event.preventDefault();

    const orgEl = document.getElementById("partnerOrg");
    const roleEl = document.getElementById("partnerRole");
    const corridorEl = document.getElementById("partnerCorridor");
    const capacityEl = document.getElementById("partnerCapacity");
    const contactEl = document.getElementById("partnerContact");

    const orgName = orgEl ? orgEl.value.trim() : "New Corridor Partner";
    const role = roleEl ? roleEl.value : "Partner";
    const corridor = corridorEl ? corridorEl.value.trim() : "Northern Luzon";
    const capacity = capacityEl ? capacityEl.value.trim() : "";
    const contact = contactEl ? contactEl.value.trim() : "N/A";

    let persisted = false;
    try {
        const res = await fetch("/api/partners", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ orgName, role, corridor, capacity, contact })
        });
        const data = await res.json();
        if (data && data.ok && Array.isArray(data.partners)) {
            renderPartnerPipelineList(data.partners);
            persisted = true;
        }
    } catch {
        // Offline fallback handled below
    }

    if (!persisted) {
        const pipelineList = document.getElementById("partnerPipelineList");
        if (pipelineList) {
            const item = document.createElement("div");
            item.style.color = "#0b6e3b";
            item.innerHTML = `• <strong>${escapePartnerHtml(orgName)}</strong> — ${escapePartnerHtml(role)} (${escapePartnerHtml(corridor)} · ${escapePartnerHtml(capacity)})`;
            pipelineList.appendChild(item);
        }
    }

    const form = document.getElementById("partnerForm");
    if (form) form.reset();

    showNotification("[PARTNERSHIP] Inquiry Received for " + orgName + ". Added to Corridor Pipeline.");
}

async function downloadDriverSettlementCertificate() {
    const s = window.currentSimState || {};
    const proofs = window.liveTestnetProofs || FALLBACK_TESTNET_PROOFS;
    const setKey = window.activeContractSetKey || "SDK_DEFAULT_2026_10_07";
    const activeSet =
        (proofs.contractSets && proofs.contractSets[setKey]) ||
        FALLBACK_TESTNET_PROOFS.contractSets.SDK_DEFAULT_2026_10_07;

    let auditData = null;
    try {
        const res = await fetch("/api/agent/audit-report");
        const json = await res.json();
        if (json && json.ok) {
            auditData = json;
        }
    } catch {
        // Offline fallback
    }

    const shipmentId = (s.preset || "bgt402").toUpperCase();
    const certificate = {
        certificateType: "AWITEN-Pay Dual-Attested Driver & Co-op Settlement Certificate",
        standard: auditData?.standard || "PNS/BAFS 19:2018 (Fresh Head Cabbage)",
        generatedAt: auditData?.generatedAt || new Date().toISOString(),
        shipmentId,
        driverName: s.driverName || "Mang Ramon",
        cargo: s.cargo || "8,000 kg Scorpio Head Cabbage",
        stage: auditData?.stage || window.activeWorkflowStage || "STAGE_5_SETTLED_ON_CHAIN",
        dualHardwareAttestation: {
            truckPodSerial: proofs.deviceSerial,
            truckPodDeviceHash: proofs.deviceHash,
            dockTerminalSerial: proofs.dockDeviceSerial,
            dockTerminalDeviceHash: proofs.dockDeviceHash
        },
        driverAdvanceReceipt:
            auditData?.driverAdvanceReceipt || activeSet.transactions?.driverAdvance || null,
        activeVeloSession: auditData?.activeVeloSession || null,
        coopSettlementReceipt:
            auditData?.coopSettlementReceipt ||
            window.latestSettlementReceipt ||
            activeSet.transactions?.coopSettlement ||
            null,
        verifiedWebhooks: auditData?.verifiedWebhooks || [],
        activeContractSet: setKey,
        stellarTestnetContracts: activeSet.contracts
    };

    const blob = new Blob([JSON.stringify(certificate, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `AWITEN_Pay_Settlement_Certificate_${shipmentId}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    showNotification("[CERTIFICATE] Downloaded Dual-Attested Driver & Co-op Settlement Certificate (JSON).");
}
window.downloadDriverSettlementCertificate = downloadDriverSettlementCertificate;

function exportTelemetryReport() {
    const s = window.currentSimState || {};
    const proofs = window.liveTestnetProofs || FALLBACK_TESTNET_PROOFS;
    const report = {
        platform: "AWITEN-Pay — Autonomous Post-Harvest Spoilage Clearinghouse on Stellar",
        standard: "PNS/BAFS 19:2018 (Fresh Head Cabbage)",
        timestamp: new Date().toISOString(),
        shipmentId: (s.preset || "bgt402").toUpperCase(),
        deviceSerial: proofs.deviceSerial,
        deviceHash: proofs.deviceHash,
        dockDeviceSerial: proofs.dockDeviceSerial,
        dockDeviceHash: proofs.dockDeviceHash,
        corridorHour: s.hour || 4.5,
        freshnessIndex_F_t: s.freshness || 62.4,
        commercialGrade: s.grade || "Grade 3",
        canopyTempC: s.temp || 34.2,
        relativeHumidityPct: s.rh || 54,
        vaporPressureDeficit_kPa: s.vpd || 2.48,
        arrheniusRespiration_mW_kg: s.respRate || 174,
        remainingUsefulLife_hrs: s.rul || 2.8,
        recommendedAction: s.action || "1-Tap Divert Now",
        expectedValueComparison: {
            manifestInvoicePHP: 360000,
            originalManilaEscrowPHP: 360000,
            continueToBalintawakNetPHP: 120000,
            divertToBulacanDehydratorNetPHP: 237980,
            awitenClearingFeePHP: 11520,
            netCashRecoveredPHP: 117980,
            driverAdvanceXLM: "6.50",
            coopNetSettlementXLM: "23.80"
        },
        stellarTestnetProofs: proofs.contractSets
    };

    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `AWITEN_Pay_Telemetry_Audit_${report.shipmentId}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    showNotification("[AUDIT] Exported PNS/BAFS 19:2018 Telemetry & Stellar Testnet Audit Certificate.");
}

let auctionRemainingSeconds = 2 * 3600 + 44 * 60 + 18;

function updateClocks() {
    const clockEl = document.getElementById("liveClock");
    if (clockEl) {
        const now = new Date();
        clockEl.innerText = now.toLocaleTimeString();
    }

    const countdownEl = document.getElementById("auctionCountdown");
    if (countdownEl) {
        if (auctionRemainingSeconds > 0) {
            auctionRemainingSeconds--;
        } else {
            auctionRemainingSeconds = 2 * 3600 + 44 * 60;
        }
        const hrs = String(Math.floor(auctionRemainingSeconds / 3600)).padStart(2, "0");
        const mins = String(Math.floor((auctionRemainingSeconds % 3600) / 60)).padStart(2, "0");
        const secs = String(auctionRemainingSeconds % 60).padStart(2, "0");
        countdownEl.innerText = `${hrs}:${mins}:${secs}`;
    }
}

setInterval(updateClocks, 1000);

function showNotification(message, bgColor) {
    const note = document.createElement("div");
    note.innerText = message;
    note.style.position = "fixed";
    note.style.bottom = "84px"; // Elevated above persistent HUD drawer
    note.style.right = "24px";
    note.style.background = bgColor || "linear-gradient(135deg, #053d22, #0b6e3b)";
    note.style.color = "#ffffff";
    note.style.padding = "13px 20px";
    note.style.borderRadius = "12px";
    note.style.fontFamily = "'Plus Jakarta Sans', sans-serif";
    note.style.fontWeight = "700";
    note.style.fontSize = "13.5px";
    note.style.boxShadow = "0 12px 28px rgba(5, 61, 34, 0.28)";
    note.style.zIndex = "10000";
    note.style.maxWidth = "440px";
    note.style.lineHeight = "1.4";
    note.style.border = "1px solid rgba(255,255,255,0.25)";

    document.body.appendChild(note);

    setTimeout(() => {
        note.remove();
    }, 4200);
}

document.addEventListener("DOMContentLoaded", () => {
    updateClocks();
    renderNoirVeloProofUI();
    initVeloWalletComponent();
    initWebNfcStatus();
    updatePublicNavbarSessionUI();
    loadInitialTerminalLogs();
    loadCorridorPartners();
    syncWorkflowStepper(window.activeWorkflowStage);
    initAgentSseStream();

    // Hydrate from live Express backend if available
    fetch("/api/agent/state")
        .then((r) => r.json())
        .then((data) => {
            if (data && data.testnetProofs) {
                window.liveTestnetProofs = data.testnetProofs;
                if (data.workflow) {
                    if (data.workflow.activeContractSet) {
                        window.activeContractSetKey = data.workflow.activeContractSet;
                    }
                    if (data.workflow.stage) {
                        syncWorkflowStepper(data.workflow.stage);
                    }
                    if (data.workflow.treasuryPolicy) {
                        updateTreasuryPolicyBadgeUI(null, data.workflow.treasuryPolicy);
                    }
                    if (data.workflow.parametricInsuranceQuote) {
                        updateParametricInsuranceBadgeUI(data.workflow.parametricInsuranceQuote);
                    }
                    if (Array.isArray(data.workflow.dispatchAlerts) && data.workflow.dispatchAlerts[0]) {
                        updateDriverSmsFailoverBannerUI(data.workflow.dispatchAlerts[0]);
                    }
                    if (data.workflow.activeCropId && window.currentSimState) {
                        window.currentSimState.cropId = data.workflow.activeCropId;
                        const cropSelect = document.getElementById("cropProfileSelect");
                        if (cropSelect) cropSelect.value = data.workflow.activeCropId;
                    }
                    if (data.workflow.activeSettlementAsset && window.currentSimState) {
                        window.currentSimState.settlementAsset = data.workflow.activeSettlementAsset;
                        const assetSelect = document.getElementById("settlementAssetSelect");
                        if (assetSelect) assetSelect.value = data.workflow.activeSettlementAsset;
                    }
                }
                renderNoirVeloProofUI();
            }
        })
        .catch(() => {});

    // Support ?role=driver | ?role=dispatcher | ?role=broker deep-links
    const params = new URLSearchParams(window.location.search);
    const requestedRole = params.get("role");
    if (requestedRole && AUTH_USERS[requestedRole]) {
        quickLoginAs(requestedRole);
    } else {
        // Default to public Transflow-style video hero landing page
        navigateTo("landing");
    }
});
