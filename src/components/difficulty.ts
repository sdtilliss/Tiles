export function difficultyLabel(level: number): string {
  if (level >= 100) return 'Max';
  if (level >= 80) return 'Expert';
  if (level >= 60) return 'Strong';
  if (level >= 40) return 'Club';
  if (level >= 20) return 'Casual';
  return 'Beginner';
}

/** One short line: the sidebar adds a lock note after it and the pair should fit on two lines. */
export function difficultyDescription(level: number): string {
  if (level >= 100) return 'Looks ahead and solves the endgame.';
  if (level >= 80) return 'Strong moves and smart rack management.';
  if (level >= 60) return 'Good words, sensible tile management.';
  if (level >= 40) return 'Solid, but often misses the best spot.';
  if (level >= 20) return 'Everyday words for modest scores.';
  return 'Short, simple words. Very forgiving.';
}
