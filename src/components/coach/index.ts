/**
 * Coach UI: presentational components with typed props and no data fetching.
 * No DeepSpace imports, so they render in the Picture-in-Picture window and
 * in /ui with mock data.
 */

export * from './types'
export { STRETCHES, DISCOMFORT_LABELS, sidesLabel, sideLabel } from './stretches'
export { formatClock, formatSeconds, formatPercent, formatMinutes } from './format'
export { Cat, type CatPose, type CatProps } from './Cat'
export { MockFeed } from './MockFeed'
export {
  OnboardingShell,
  StepProgress,
  onboardingSteps,
  type OnboardingStep,
  type OnboardingShellProps,
} from './OnboardingShell'
export { CameraStage, type CameraStatus, type CameraStageProps } from './CameraStage'
export { SidewaysCheck, type SidewaysCheckProps } from './SidewaysCheck'
export { DiscomfortPicker, type DiscomfortPickerProps } from './DiscomfortPicker'
export { BuildingPlan } from './BuildingPlan'
export { CatLoading } from './CatLoading'
export { PlanView, type PlanViewProps } from './PlanView'
export { WorkWidget, type WorkWidgetProps, type WidgetNotice } from './WorkWidget'
export { WorkReport, type WorkReportProps } from './WorkReport'
export { HoldRing, type HoldRingProps, type HoldState } from './HoldRing'
export { GuidedSession, type GuidedSessionProps } from './GuidedSession'
export { SessionSummary, type SessionSummaryProps } from './SessionSummary'
export { HomeHub, type HomeHubProps } from './HomeHub'
