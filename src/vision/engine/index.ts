/**
 * Public API of the vision engine. Import from '@/vision/engine'.
 * See engine.ts for a usage walkthrough and react.tsx for the React bindings.
 * Work mode's Picture-in-Picture is src/workmode/use-pip-window.ts (vision-pip.ts
 * is /debug's pop-out).
 */

export { createVisionEngine } from './engine'
export type { EngineStatus, VisionEngine, VisionEngineOptions } from './engine'
export { createEmitter } from './emitter'
export type { Emitter, Listener, Unsubscribe } from './emitter'
export { createCameraSource, createManualSource } from './source'
export type { CameraSourceOptions, FrameSource, FrameSourceInfo, ManualSource } from './source'
export type { EngineFrame, FrameTask } from './types'
export { SKELETON_COLORS } from './view'
export type { ViewOptions } from './view'

export { createCalibrationTask } from './tasks/calibration'
export type { CalibrationHandle, CalibrationOptions, CalibrationOutcome } from './tasks/calibration'
export { createWorkModeTask } from './tasks/work-mode'
export type { WorkModeHandle, WorkModeOptions, WorkModeState } from './tasks/work-mode'
export { createStretchTask } from './tasks/stretch'
export type { StretchHandle, StretchOptions, StretchResult } from './tasks/stretch'

export { useVisionEngine, useVisionEvents, useVisionFrames, useVisionSnapshot, VisionView } from './react'
export type { UseVisionEngine } from './react'

// Re-exported so pages need one import for everything vision.
export type { VisionEvent } from '../events'
export type { Baseline } from '../slouch'
export { createDriftAccumulator } from '../calibration'
export type { DriftAccumulator, DriftSummary } from '../calibration'
export { ENABLED_STRETCH_IDS, EXPERIMENTAL_STRETCH_IDS, STRETCH_DETECTORS, TESTABLE_STRETCH_IDS } from '../stretches'
export type { ExperimentalStretchId, LibraryStretchId, Side, StretchRunnerState, VisionStretchId } from '../stretches'
