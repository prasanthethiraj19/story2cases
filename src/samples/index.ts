import { parseStory } from '../parsers/story.js';
import { generateTestCases } from '../core/generator.js';
import type { DocModel } from '../exporters/model.js';
import type { GenerationResult } from '../types.js';

export const SAMPLE_STORY_ID = 'S2C-101';

export const SAMPLE_STORY_TEXT = `# S2C-101 Member sign-in with a saved cart

As a returning member I want to sign in and find my saved cart so that I can finish a purchase quickly

## Acceptance Criteria

- Given a registered member with a saved cart When they sign in with valid credentials Then they land on the cart page with every item restored
- Given a member who enters a wrong password When they fail three attempts Then the account is locked for 15 minutes and they are told how to unlock it
- The password must be 8-64 characters
- Given a member on the cart When they apply a coupon code of 4-12 characters Then the total updates and the discount is itemised
- Given a cart with items When the member pays by card Then an order is created and a receipt is emailed
- Given a member When they search products by keyword and filter by price Then matching products are listed
- Given a member When they upload an avatar of up to 2 MB Then it is saved and shown on their profile

Tags: checkout, auth, search, upload

Priority: High
`;

export function buildSampleResult(): GenerationResult {
  return generateTestCases(parseStory(SAMPLE_STORY_TEXT));
}

/**
 * The downloadable sample is deliberately a plain requirement document, so a
 * user can download it, attach it back in the app, and get the same result.
 */
export function sampleStoryModel(): DocModel {
  const story = parseStory(SAMPLE_STORY_TEXT);
  return {
    title: `${story.id} Member sign-in with a saved cart`,
    meta: [],
    sections: [
      {
        heading: 'User story',
        blocks: [
          {
            type: 'para',
            text: `As a ${story.persona ?? 'returning member'} I want ${story.iWant ?? 'to sign in'} so that ${story.soThat ?? 'I can finish my purchase quickly'}.`,
          },
        ],
      },
      {
        heading: 'Acceptance criteria',
        blocks: [
          {
            type: 'table',
            headers: ['AC', 'Criterion'],
            rows: story.acceptanceCriteria.map((ac) => [ac.id, ac.text]),
          },
        ],
      },
      {
        heading: 'Tags',
        blocks: [{ type: 'para', text: story.tags.join(', ') }],
      },
      {
        heading: 'Priority',
        blocks: [{ type: 'para', text: story.priority ?? 'P0' }],
      },
    ],
  };
}

export const SAMPLE_STORY_PDF_NOTE =
  'Sample requirement document. Attach it back in the app to generate the same test cases, traceability matrix, plan, and strategy.';

