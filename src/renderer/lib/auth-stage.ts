export type AuthStage =
  | 'unauthenticated'
  | 'opening_browser'
  | 'callback_received'
  | 'exchanging'
  | 'authenticated'
  | 'failed'
