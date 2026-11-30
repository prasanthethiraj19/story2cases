import { app } from '../src/server/index.js';

// Vercel runs this module as a Node function. The Express app in src/server
// already serves both the API and the static web/ UI, so it can be exported
// directly as the handler.
export default app;
