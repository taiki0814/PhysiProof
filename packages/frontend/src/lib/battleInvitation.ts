type InvitationSettings = {
  opponentCount: number;
  startsAt: string;
  endsAt: string;
  spotsEnabled: boolean;
  chestsEnabled?: boolean;
  regionReady: boolean;
};

/** UI feedback only. The server still checks permission, dates, region and all battle rules. */
export function battleInvitationIssue(settings: InvitationSettings, now = Date.now()): string | null {
  if (!settings.opponentCount) return '対戦相手を1チーム以上選択してください。';
  const start = Date.parse(settings.startsAt), end = Date.parse(settings.endsAt);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return '開始日時と終了日時を入力してください。';
  if (start <= now) return '開始日時を過ぎています。未来の日時に変更してください。';
  if (end <= start) return '終了日時は開始日時より後にしてください。';
  if ((settings.spotsEnabled||settings.chestsEnabled) && !settings.regionReady) return '「リーダーの現在地を確認」を押して配置する都道府県を確認してください。配置しない場合はスポットと宝箱をOFFにできます。';
  return null;
}
