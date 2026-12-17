// SQLite keeps numeric presets as integers and uploaded paths as text.
export const iconSchema = {
  type: ['integer', 'string'], minimum: 0, maximum: 29,
  pattern: '^/uploads/[a-f0-9-]{36}\\.(jpg|png|webp)$',
};
