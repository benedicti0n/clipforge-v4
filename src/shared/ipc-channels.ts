/** Every IPC channel name lives here so main, preload and the contract cannot drift. */
export const IPC = {
  appInfo: 'app:info',
  settingsGet: 'settings:get',
  settingsUpdate: 'settings:update',
  settingsPickFolder: 'settings:pickFolder',
  projectsList: 'projects:list',
  projectsGet: 'projects:get',
  projectsCreate: 'projects:create',
  projectsOpen: 'projects:open',
  projectsRename: 'projects:rename',
  projectsDelete: 'projects:delete',
  projectsSetStepStatus: 'projects:setStepStatus',
  projectsReveal: 'projects:reveal',
  secretsList: 'secrets:list',
  secretsAdd: 'secrets:add',
  secretsRemove: 'secrets:remove',
  secretsSetActive: 'secrets:setActive',
  doctorRun: 'doctor:run',
  sourceInspect: 'source:inspect',
  sourceIngestUpload: 'source:ingestUpload',
  sourceIngestYoutube: 'source:ingestYoutube',
  sourceRemove: 'source:remove',
  sourceYtdlpStatus: 'source:ytdlpStatus',
  sourceYtdlpInstall: 'source:ytdlpInstall',
  sourceYtdlpUpdate: 'source:ytdlpUpdate',
  jobsStartDemo: 'jobs:startDemo',
  jobsCancel: 'jobs:cancel',
  jobEvent: 'job:event',
  mediaUrl: 'media:url',
  systemCopyText: 'system:copyText'
} as const

export type IpcChannelName = (typeof IPC)[keyof typeof IPC]
export const JOB_EVENT_CHANNEL = IPC.jobEvent
