export interface HandLandmark {
  x: number;
  y: number;
  z: number;
}

// 0 is a fist, 1–4 count any extended fingers, and 5 is an open palm.
export type FingerPose = 0 | 1 | 2 | 3 | 4 | 5;
export type HandPose = FingerPose | 'pinch' | null;

const fingerJoints = [5, 9, 13, 17];
const stableSamples = 3;
const maxSampleGap = 500;
const sequenceHold = 550;
const nextNumberWindow = 5000;
const fistWindow = 1500;

export function readFingerPose(
  landmarks: readonly HandLandmark[],
  aspectRatio: number,
): HandPose {
  if (landmarks.length < 21) return null;

  const points = landmarks.map(({ x, y, z }) => ({ x: x * aspectRatio, y, z: z * aspectRatio }));
  const wrist = points[0];
  const distance = (a: HandLandmark, b: HandLandmark) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  const palmLength = distance(wrist, points[9]);
  const palmWidth = distance(points[5], points[17]);
  if (!palmLength || !palmWidth) return null;

  const fingers = fingerJoints.map(base => {
    const knuckle = points[base];
    const joint = points[base + 1];
    const tip = points[base + 3];
    const alignment = (
      (joint.x - knuckle.x) * (tip.x - joint.x) +
      (joint.y - knuckle.y) * (tip.y - joint.y) +
      (joint.z - knuckle.z) * (tip.z - joint.z)
    ) / (distance(joint, knuckle) * distance(tip, joint));
    const reach = (distance(wrist, tip) - distance(wrist, knuckle)) / palmLength;

    if (alignment >= 0.65 && reach >= 0.20) return 'extended';
    if (alignment <= 0.45 || reach <= 0.12) return 'curled';
    return 'uncertain';
  });

  const thumb = points[4];
  const indexTip = points[8];
  const indexBase = points[5];
  const pinkyBase = points[17];
  // Project onto the palm's width so a thumb tucked across the palm stays folded.
  const thumbOutsidePalm = (
    (thumb.x - indexBase.x) * (indexBase.x - pinkyBase.x) +
    (thumb.y - indexBase.y) * (indexBase.y - pinkyBase.y) +
    (thumb.z - indexBase.z) * (indexBase.z - pinkyBase.z)
  ) / palmWidth;
  const thumbReachesPastPalm = distance(wrist, thumb) - distance(wrist, indexBase) > palmLength * 0.25;
  const thumbExtended = distance(thumb, points[2]) > palmLength * 0.46
    && (thumbOutsidePalm > palmLength * 0.14 || thumbReachesPastPalm);
  const pinch = fingers[0] !== 'extended'
    && distance(thumb, indexTip) < palmLength * 0.19
    && distance(wrist, indexTip) - distance(wrist, indexBase) > palmLength * 0.20;
  if (pinch) return 'pinch';

  const count = fingers.filter(finger => finger === 'extended').length + Number(thumbExtended);
  const uncertain = fingers.filter(finger => finger === 'uncertain').length;
  // A side-on fist can hide one finger behind the other three.
  if (count === 0 && uncertain <= 1) return 0;
  return uncertain === 0 ? count as FingerPose : null;
}

export interface PhotoPoseEvent {
  pose: HandPose;
  startsShow: boolean;
  sequenceStep: number;
}

export function createPhotoPoseTracker() {
  type Observation = HandPose | 'missing';
  let candidate: Observation = null;
  let stable: Observation = null;
  let samples = 0;
  let lastSample = -Infinity;
  let sequenceStep = 0;
  let lastNumberAt = -Infinity;
  let candidateSince = 0;

  return (pose: HandPose, present: boolean, now: number): PhotoPoseEvent | null => {
    const observed = present ? pose : 'missing';
    const sampleGap = now - lastSample;
    const previousStep = sequenceStep;
    if (sampleGap > fistWindow) sequenceStep = 0;
    if (observed !== candidate || sampleGap > maxSampleGap) {
      candidate = observed;
      candidateSince = now;
      samples = 0;
    }
    lastSample = now;
    samples++;

    const changed = samples >= stableSamples && observed !== stable;
    if (changed) stable = observed;

    const heldNumber = typeof observed === 'number' && observed >= 1 && observed <= 4
      && samples >= stableSamples && now - candidateSince >= sequenceHold;
    if (heldNumber && observed === sequenceStep) lastNumberAt = now;
    const stepWindow = sequenceStep === 4 ? fistWindow : nextNumberWindow;
    if (now - lastNumberAt > stepWindow) sequenceStep = 0;

    let startsShow = false;
    if (changed && (stable === 0 || stable === 'missing' || stable === 5 || stable === 'pinch')) {
      startsShow = stable === 0 && sequenceStep === 4;
      sequenceStep = 0;
    } else if (heldNumber && observed !== sequenceStep) {
      // Only deliberately held numbers affect the sequence. Short transition poses still select photos.
      sequenceStep = observed === sequenceStep + 1 ? observed : observed === 1 ? 1 : 0;
      if (sequenceStep > 0) lastNumberAt = now;
    }

    if (!changed && sequenceStep === previousStep) return null;
    return {
      pose: stable === 'missing' ? null : stable,
      startsShow,
      sequenceStep,
    };
  };
}
