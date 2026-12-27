import { asArray } from './format';

/**
 * The API describes a candidate three ways: the Submit Box is flat, a role's
 * applicants nest the CV, and candidate search uses the user's own columns.
 * Every screen works with this one shape instead.
 */
export function toCandidate(row) {
  const cv = row.cv || row;
  return {
    applicationId: row.application_id || (row.cv ? row.id : null),
    candidateId: row.candidate_id || row.id,
    status: row.application_status || (row.cv ? row.status : null),
    appliedAt: row.applied_at || null,
    jobTitle: row.job_title || null,
    name: row.candidate_name || row.full_name || 'Candidate',
    email: row.candidate_email || row.email || '',
    phone: cv.phone || '',
    location: cv.location || '',
    summary: cv.summary || '',
    experience: asArray(cv.experience),
    education: asArray(cv.education),
    skills: asArray(cv.skills),
  };
}

/** Application statuses, worded for each side. `id` is what the API stores. */
export const STATUSES = [
  { id: 'pending', employer: 'New', candidate: 'Sent', tone: 'info', icon: 'paper-plane-outline' },
  { id: 'reviewed', employer: 'Reviewed', candidate: 'Reviewed', tone: 'neutral', icon: 'eye-outline' },
  { id: 'shortlisted', employer: 'Shortlisted', candidate: 'Shortlisted', tone: 'success', icon: 'star-outline' },
  { id: 'rejected', employer: 'Rejected', candidate: 'Not selected', tone: 'danger', icon: 'close-circle-outline' },
];

export const statusOf = (id) => STATUSES.find((s) => s.id === id) || STATUSES[0];
