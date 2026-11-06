export function difficultyLabel(level: number): string {
  if (level >= 100) return 'Max';
  if (level >= 80) return 'Expert';
  if (level >= 60) return 'Strong';
  if (level >= 40) return 'Club';
  if (level >= 20) return 'Casual';
  return 'Beginner';
}

export function difficultyDescription(level: number): string {
  if (level >= 100) return 'Thinks a few seconds a move: tests its best options against your likely replies, and solves the endgame once the bag is empty.';
  if (level >= 80) return 'Finds strong moves almost every turn and manages its rack well.';
  if (level >= 60) return 'A strong club player: good words and sensible tile management.';
  if (level >= 40) return 'Solid play, but regularly misses the best spot.';
  if (level >= 20) return 'Plays everyday words for modest scores.';
  return 'Short, simple words. Very forgiving.';
}
