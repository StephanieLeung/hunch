/**
 * Public API of the vision engine. Import from '@/vision/engine'.
 * See engine.ts for a usage walkthrough, react.tsx for the React bindings,
 * and src/workmode/vision-pip.ts for Picture-in-Picture.
 */

export { createVisionEngine } from './engine'
export type { EngineStatus, VisionEngine, VisionEngineOptions } from './engine'
export { createEmitter } from './emitter'
export type { Emitter, Listener, Unsubscribe } from './emitter'
export { createCameraSource, createManualSource } from './source'
export type { FrameSource, FrameSourceInfo, ManualSource } from './source'
export type { EngineFrame, FrameTask } from './types'
export { SKELETON_COLORS } from './view'
export type { ViewOptions } from './view'

export { createCalibrationTask } from './tasks/calibration'
export type { CalibrationHandle, CalibrationOptions, CalibrationOutcome } from './tasks/calibration'
export { createSideCalibrationTask } from './tasks/side-calibration'
export type {
  SideCalibrationHandle,
  SideCalibrationOptions,
  SideCalibrationOutcome,
  SideCalibrationState,
} from './tasks/side-calibration'
export type { SideBaseline, SideMetrics, SideSummary } from '../side'
export { createWorkModeTask } from './tasks/work-mode'
export type { WorkModeHandle, WorkModeOptions, WorkModeState } from './tasks/work-mode'
export { createStretchTask } from './tasks/stretch'
export type { StretchHandle, StretchOptions, StretchResult } from './tasks/stretch'

export { useVisionEngine, useVisionEvents, useVisionFrames, useVisionSnapshot, VisionView } from './react'
export type { UseVisionEngine } from './react'

// Re-exported so pages need one import for everything vision.
export type { VisionEvent } from '../events'
export type { Baseline } from '../slouch'
export type { DriftSummary } from '../calibration'
export { ENABLED_STRETCH_IDS, STRETCH_DETECTORS } from '../stretches'
export type { Side, StretchRunnerState, VisionStretchId } from '../stretches'
