/**
 * The Quest row's badge, its word (Connected, Asleep, Disconnected or Refreshing) and tone, from one reading: the row and
 * the folded Prerequisites header of Debug Tests both show it from here.
 */
export function questBadge(status: { quest?: { asleep?: boolean } | null } | null | undefined) {
  const quest = status?.quest;
  return { label: !status ? 'Refreshing' : quest?.asleep ? 'Asleep' : quest ? 'Connected' : 'Disconnected',
    tone: quest?.asleep ? 'warn' as const : quest ? 'ok' as const : 'neutral' as const };
}
