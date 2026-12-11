import { forwardAssistant } from '../../../../backend/assistant-bridge';

export function POST(request: Request) {
  return forwardAssistant(request, 'cancel-review');
}
