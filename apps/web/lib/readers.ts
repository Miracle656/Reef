/**
 * The readers chat apps send to a link, to show what it is about. The browsers
 * inside those apps say something else: Viber's ends in "Viber/27.7", and its
 * reader's in "Viber" alone.
 *
 * They get two things others don't: a page's title and picture in its head,
 * where they look for them (next.config.ts), and how much a payment link asks
 * for (middleware.ts).
 */
export const READERS = /facebookexternalhit|facebot|twitterbot|telegrambot|whatsapp\/|linkedinbot|slackbot|discordbot|skypeuripreview|redditbot|^googlemessages\b|^snap url preview|^viber\b|\bviber$|iframely|embedly|bluesky cardyb/i;
