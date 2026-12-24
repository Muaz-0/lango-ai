// The meetings that can be rehearsed in "Practice your meeting". Only the key goes to the server, which
// holds the role the AI plays for each (api/agent.js, SCENES), so the two lists must name the same keys.
// The texts are English keys; screens translate them with t().
export type MeetingKey = 'standup' | 'manager' | 'client' | 'disagree' | 'idea' | 'interview' | 'negotiate' | 'phone';

export const MEETINGS: { key: MeetingKey; icon: string; title: string; with: string; you: string }[] = [
  { key: 'standup', icon: 'people', title: 'Daily stand-up', with: 'Your team lead', you: 'Give your update: what you did, what comes next, what is blocking you.' },
  { key: 'manager', icon: 'briefcase', title: 'One-to-one with your manager', with: 'Your manager', you: 'Ask for something you need: feedback, more time, support or a raise.' },
  { key: 'client', icon: 'call', title: 'A client call about a delay', with: 'An unhappy client', you: 'Explain the delay, stay calm and say what happens next.' },
  { key: 'disagree', icon: 'swap-horizontal', title: 'Disagree politely', with: 'A colleague with a plan', you: 'You do not agree with the plan. Say so politely and offer another way.' },
  { key: 'idea', icon: 'bulb', title: 'Present your idea', with: 'Your team', you: 'Pitch an idea in the team meeting and answer their questions.' },
  { key: 'interview', icon: 'ribbon', title: 'A job interview', with: 'The hiring manager', you: 'Answer the interview questions and say why you fit the job.' },
  { key: 'negotiate', icon: 'pricetag', title: 'Agree on a price', with: 'A buyer who wants it cheaper', you: 'You are selling something. Hold your price politely and close the deal.' },
  { key: 'phone', icon: 'calendar', title: 'Book an appointment by phone', with: 'The person at the front desk', you: 'Call, say what you need and agree on a day and time.' },
];

export const meetingOf = (key: unknown) => MEETINGS.find((m) => m.key === key) || null;
