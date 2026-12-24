import {TEST_ICON} from '../shared/test.ts';

// SQLite keeps numeric presets as integers and uploaded paths as text.
export const iconSchema = {
  type: ['integer', 'string'], minimum: 0, maximum: 60, not: {const: TEST_ICON},
  pattern: '^/uploads/[a-f0-9-]{36}\\.(jpg|png|webp)$',
};
