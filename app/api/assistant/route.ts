import { forwardAssistant } from '../../../backend/assistant-bridge';

export const maxDuration = 40;

export function POST(request: Request) {
  return forwardAssistant(request, 'chat');
}

export function DELETE(request: Request) {
  return forwardAssistant(request, 'delete');
}
