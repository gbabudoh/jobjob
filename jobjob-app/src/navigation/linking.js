import { Platform } from 'react-native';

/**
 * Browser URLs, so the browser's own back button and page refresh work.
 * Web only: on phones the `jobjob://` scheme is used for sign-in and payment
 * returns, which must not be treated as screens.
 *
 * `initialRouteName` puts the tabs underneath a deep-linked screen, so its
 * back arrow always has somewhere to go.
 */
const SCREENS = {
  candidate: {
    initialRouteName: 'Home',
    screens: {
      Home: { screens: { Jobs: '', Applied: 'applied', Inbox: 'inbox', MyCV: 'cv', Account: 'account' } },
      JobDetail: 'jobs/:jobId',
      CVBuilder: 'cv/edit',
      Chat: 'inbox/:applicationId',
    },
  },
  employer: {
    initialRouteName: 'Home',
    screens: {
      Home: {
        screens: { Roles: '', SubmitBox: 'applicants', Inbox: 'inbox', Candidates: 'candidates', Account: 'account' },
      },
      PostJob: 'roles/new',
      RoleApplicants: 'roles/:jobId/applicants',
      Applicant: 'applicants/:applicationId',
      Candidate: 'candidates/:candidateId',
      Chat: 'inbox/:applicationId',
    },
  },
};

export const linkingFor = (role) => ({
  enabled: Platform.OS === 'web' && Boolean(SCREENS[role]),
  prefixes: [],
  config: SCREENS[role],
});
