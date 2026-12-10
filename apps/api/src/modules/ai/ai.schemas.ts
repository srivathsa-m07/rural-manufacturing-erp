import type { AiChatRequest, AiFeedbackRating, AiFeedbackRequest } from '@kottravai/shared';
import { BadRequestError } from '../../lib/http.js';
import { asRecord, optionalString, requireEnum } from '../../lib/validation.js';

export const MAX_AI_QUESTION_LENGTH = 500;
export const MAX_AI_CHAT_MESSAGE_LENGTH = 1500;
export const MAX_AI_FEEDBACK_COMMENT_LENGTH = 1000;

const FEEDBACK_RATINGS: readonly AiFeedbackRating[] = ['HELPFUL', 'NOT_HELPFUL'];
// Disallow ASCII control chars except tab/newline/carriage-return.
// eslint-disable-next-line no-control-regex
const UNSAFE_CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

export function parseAiQueryQuestion(questionRaw: unknown): string {
  if (typeof questionRaw !== 'string' || !questionRaw.trim()) {
    throw new BadRequestError('Field "question" must be a non-empty string.');
  }

  const question = questionRaw.trim();
  if (question.length > MAX_AI_QUESTION_LENGTH) {
    throw new BadRequestError(
      `Question cannot exceed ${String(MAX_AI_QUESTION_LENGTH)} characters.`,
    );
  }

  if (UNSAFE_CONTROL_CHARS.test(question)) {
    throw new BadRequestError('Question contains unsupported control characters.');
  }

  return question;
}

export function parseAiChatBody(bodyRaw: unknown): AiChatRequest {
  const body = asRecord(bodyRaw);
  const conversationId = optionalString(body.conversationId, 'conversationId');
  const rawMessage = body.message ?? body.question;

  if (typeof rawMessage !== 'string' || !rawMessage.trim()) {
    throw new BadRequestError('Field "message" must be a non-empty string.');
  }

  const message = rawMessage.trim();
  if (message.length > MAX_AI_CHAT_MESSAGE_LENGTH) {
    throw new BadRequestError(
      `Message cannot exceed ${String(MAX_AI_CHAT_MESSAGE_LENGTH)} characters.`,
    );
  }

  if (UNSAFE_CONTROL_CHARS.test(message)) {
    throw new BadRequestError('Message contains unsupported control characters.');
  }

  return {
    message,
    ...(conversationId ? { conversationId } : {}),
  };
}

export function parseAiFeedbackBody(bodyRaw: unknown): AiFeedbackRequest {
  const body = asRecord(bodyRaw);
  const rating = requireEnum(body.rating, FEEDBACK_RATINGS, 'rating');
  const conversationId = optionalString(body.conversationId, 'conversationId');
  const messageId = optionalString(body.messageId, 'messageId');
  const question = optionalString(body.question, 'question');
  const comment = optionalString(body.comment, 'comment');

  if (question && question.length > MAX_AI_QUESTION_LENGTH) {
    throw new BadRequestError(
      `Field "question" cannot exceed ${String(MAX_AI_QUESTION_LENGTH)} characters.`,
    );
  }
  if (comment && comment.length > MAX_AI_FEEDBACK_COMMENT_LENGTH) {
    throw new BadRequestError(
      `Field "comment" cannot exceed ${String(MAX_AI_FEEDBACK_COMMENT_LENGTH)} characters.`,
    );
  }

  return {
    rating,
    ...(conversationId ? { conversationId } : {}),
    ...(messageId ? { messageId } : {}),
    ...(question ? { question } : {}),
    ...(comment ? { comment } : {}),
  };
}
