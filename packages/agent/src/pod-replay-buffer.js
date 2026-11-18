import {
  TRUCK_POD_DEVICE_SERIAL,
  generateHardwareProof,
  verifyHardwareProof,
} from '../../shared/src/index.js';
import { DecisionEngine } from './decision-engine.js';

function isFiniteNumeric(value) {
  return (
    value !== undefined &&
    value !== null &&
    value !== '' &&
    typeof value !== 'boolean' &&
    Number.isFinite(Number(value))
  );
}

function buildCanonicalFramePayload(frame) {
  const payload = {
    seq: Number(frame.seq),
    deviceSerial: frame.deviceSerial,
  };
  if (frame.presetId !== undefined) {
    payload.presetId = frame.presetId;
  }
  payload.hour = Number(frame.hour);
  if (frame.tempC !== undefined) {
    payload.tempC = Number(frame.tempC);
  }
  if (frame.rhPercent !== undefined) {
    payload.rhPercent = Number(frame.rhPercent);
  }
  if (frame.freshness !== undefined) {
    payload.freshness = Number(frame.freshness);
  }
  if (frame.bufferedAt !== undefined) {
    payload.bufferedAt = frame.bufferedAt;
  }
  return payload;
}

function findPayloadTamperMismatch(frame, signedPayload) {
  if (!signedPayload || typeof signedPayload !== 'object' || Array.isArray(signedPayload)) {
    return null;
  }
  const numericFields = ['seq', 'hour', 'tempC', 'rhPercent', 'freshness'];
  for (const key of numericFields) {
    if (frame[key] !== undefined && signedPayload[key] !== undefined) {
      if (Number(frame[key]) !== Number(signedPayload[key])) {
        return `${key} mismatch (frame=${frame[key]}, signed=${signedPayload[key]})`;
      }
    }
  }
  const stringFields = ['deviceSerial', 'presetId', 'bufferedAt'];
  for (const key of stringFields) {
    if (frame[key] !== undefined && signedPayload[key] !== undefined) {
      if (String(frame[key]) !== String(signedPayload[key])) {
        return `${key} mismatch (frame=${frame[key]}, signed=${signedPayload[key]})`;
      }
    }
  }
  return null;
}

/**
 * Horizon 2: Dead-Zone LittleFS Ring Buffer Simulator & Cryptographic Replay Verifier
 *
 * Models ESP32-S3 LittleFS 96h offline ring-buffer batches captured across Cordilleran
 * mountain dead zones (e.g., Halsema Highway / Marcos Highway tunnels) and replays them
 * strictly in monotonic sequence order with HMAC-SHA256 attestation verification.
 */
export class PodReplayBuffer {
  constructor(options = {}) {
    this.decisionEngine = options.decisionEngine || new DecisionEngine();
  }

  /**
   * Generate a sequential batch of offline-buffered, HMAC-SHA256 signed telemetry frames.
   */
  generateDeadZoneBatch({
    deviceSerial = TRUCK_POD_DEVICE_SERIAL,
    presetId = 'bgt402',
    startHour = 0.5,
    endHour = 2.5,
    stepHours = 0.5,
    decisionEngine,
  } = {}) {
    const start = Number(startHour);
    const end = Number(endHour);
    const step = Number(stepHours);

    if (!Number.isFinite(start) || !Number.isFinite(end) || !Number.isFinite(step) || step <= 0) {
      throw new RangeError('startHour, endHour, and positive stepHours must be finite numbers');
    }
    if (end < start) {
      throw new RangeError('endHour must be greater than or equal to startHour');
    }

    const engine = decisionEngine || this.decisionEngine;
    const stepCount = Math.floor((end - start + 1e-9) / step) + 1;
    if (stepCount > 1152) {
      throw new RangeError('Replay batch exceeds max LittleFS ring buffer capacity (1152 frames)');
    }
    const stepMs = Math.round(step * 3600 * 1000);
    const baseTimeMs = Date.now() - Math.max(0, stepCount - 1) * stepMs;
    const batch = [];

    for (let i = 0; i < stepCount; i += 1) {
      const hour = Number((start + i * step).toFixed(4));
      if (hour > end + 1e-9) break;

      const seq = i + 1;
      const derived = engine.deriveTelemetryAtHour(hour, presetId);
      const bufferedAt = new Date(baseTimeMs + i * stepMs).toISOString();

      const framePayload = {
        seq,
        deviceSerial,
        presetId: derived.presetId,
        hour: derived.hour,
        tempC: derived.tempC,
        rhPercent: derived.rhPercent,
        freshness: derived.freshness,
        bufferedAt,
      };

      const hardwareProof = generateHardwareProof(deviceSerial, framePayload);
      batch.push({
        ...framePayload,
        hardwareProof,
      });
    }

    return batch;
  }

  /**
   * Verify monotonic sequence ordering, hour progression, and HMAC-SHA256 signatures
   * across a buffered replay batch, then evaluate valid frames through DecisionEngine.
   */
  verifyAndReplayBatch(frames, decisionEngine) {
    const engine = decisionEngine || this.decisionEngine;
    if (!Array.isArray(frames)) {
      return {
        ok: false,
        verifiedCount: 0,
        rejectedCount: 1,
        rejectedReasons: ['Invalid batch: frames must be an array'],
        frames: [],
        latestEvaluation: null,
      };
    }

    let verifiedCount = 0;
    let rejectedCount = 0;
    const rejectedReasons = [];
    const replayedFrames = [];
    let latestEvaluation = null;
    let lastSeq = null;
    let lastHour = null;

    for (let idx = 0; idx < frames.length; idx += 1) {
      const frame = frames[idx];

      if (!frame || typeof frame !== 'object' || Array.isArray(frame)) {
        rejectedCount += 1;
        rejectedReasons.push(`Frame[${idx}]: must be a telemetry frame object`);
        continue;
      }

      if (typeof frame.deviceSerial !== 'string' || !frame.deviceSerial.trim()) {
        rejectedCount += 1;
        rejectedReasons.push(`Frame[${idx}]: missing valid deviceSerial`);
        continue;
      }

      if (!isFiniteNumeric(frame.seq) || !isFiniteNumeric(frame.hour)) {
        rejectedCount += 1;
        rejectedReasons.push(`Frame[${idx}]: seq and hour must be finite numbers`);
        continue;
      }

      const seq = Number(frame.seq);
      const hour = Number(frame.hour);

      const optionalNumerics = ['tempC', 'rhPercent', 'freshness'];
      let badNumericField = null;
      for (const field of optionalNumerics) {
        if (frame[field] !== undefined && !isFiniteNumeric(frame[field])) {
          badNumericField = field;
          break;
        }
      }
      if (badNumericField) {
        rejectedCount += 1;
        rejectedReasons.push(
          `Frame[${idx}] (seq=${seq}): ${badNumericField} must be a finite number`
        );
        continue;
      }

      if (lastSeq !== null && seq <= lastSeq) {
        rejectedCount += 1;
        rejectedReasons.push(
          `Frame[${idx}] (seq=${seq}): non-monotonic seq (expected > ${lastSeq})`
        );
        continue;
      }

      if (lastHour !== null && hour < lastHour) {
        rejectedCount += 1;
        rejectedReasons.push(
          `Frame[${idx}] (seq=${seq}): decreasing hour (${hour} < ${lastHour})`
        );
        continue;
      }

      if (!frame.hardwareProof) {
        rejectedCount += 1;
        rejectedReasons.push(`Frame[${idx}] (seq=${seq}): missing hardwareProof`);
        continue;
      }

      if (
        typeof frame.hardwareProof === 'object' &&
        frame.hardwareProof.deviceSerial &&
        frame.hardwareProof.deviceSerial !== frame.deviceSerial
      ) {
        rejectedCount += 1;
        rejectedReasons.push(
          `Frame[${idx}] (seq=${seq}): deviceSerial mismatch (${frame.deviceSerial} !== ${frame.hardwareProof.deviceSerial})`
        );
        continue;
      }

      const hasExplicitProofPayload =
        typeof frame.hardwareProof === 'object' && frame.hardwareProof.payload !== undefined;

      if (hasExplicitProofPayload) {
        const tamperError = findPayloadTamperMismatch(frame, frame.hardwareProof.payload);
        if (tamperError) {
          rejectedCount += 1;
          rejectedReasons.push(
            `Frame[${idx}] (seq=${seq}): payload integrity check failed (${tamperError})`
          );
          continue;
        }
      }

      const payloadToVerify = hasExplicitProofPayload
        ? frame.hardwareProof.payload
        : buildCanonicalFramePayload(frame);

      const verifyRes = verifyHardwareProof(
        frame.deviceSerial,
        payloadToVerify,
        frame.hardwareProof
      );

      if (!verifyRes.ok) {
        rejectedCount += 1;
        rejectedReasons.push(
          `Frame[${idx}] (seq=${seq}): hardware proof failed (${verifyRes.error})`
        );
        continue;
      }

      lastSeq = seq;
      lastHour = hour;

      const evaluation = engine.evaluate({
        presetId: frame.presetId || 'bgt402',
        hour,
        ...(frame.tempC !== undefined ? { tempC: Number(frame.tempC) } : {}),
        ...(frame.rhPercent !== undefined ? { rhPercent: Number(frame.rhPercent) } : {}),
        ...(frame.freshness !== undefined ? { freshness: Number(frame.freshness) } : {}),
        ...(frame.cropId ? { cropId: frame.cropId } : {}),
        ...(frame.settlementAsset ? { settlementAsset: frame.settlementAsset } : {}),
      });

      verifiedCount += 1;
      latestEvaluation = evaluation;
      replayedFrames.push({
        seq,
        deviceSerial: frame.deviceSerial,
        presetId: evaluation.presetId,
        hour,
        bufferedAt: frame.bufferedAt || null,
        hardwareVerified: true,
        deviceHash: verifyRes.deviceHash,
        proofTimestamp: verifyRes.timestamp,
        evaluation,
      });
    }

    return {
      ok: verifiedCount > 0 && rejectedCount === 0,
      verifiedCount,
      rejectedCount,
      rejectedReasons,
      frames: replayedFrames,
      latestEvaluation,
    };
  }

  static generateDeadZoneBatch(options = {}) {
    return new PodReplayBuffer().generateDeadZoneBatch(options);
  }

  static verifyAndReplayBatch(frames, decisionEngine) {
    return new PodReplayBuffer().verifyAndReplayBatch(frames, decisionEngine);
  }
}

export default PodReplayBuffer;
