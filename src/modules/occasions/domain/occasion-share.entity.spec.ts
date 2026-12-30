import { buildShare } from './__tests__/occasion.factory';

describe('OccasionShare.generatesDebt', () => {
  // The whole truth table, because getting one cell wrong means the user's
  // debt list claims someone owes them money they actually owe.
  it.each([
    ['user paid, their own share', false, true, false, 'you do not owe yourself'],
    ['user paid, a participant', false, false, true, 'they owe you back'],
    ['someone else paid, your share', true, true, true, 'you owe the payer'],
    [
      'someone else paid, a third party',
      true,
      false,
      false,
      'would be a debt between two third parties, which the model cannot hold',
    ],
  ])('%s -> %s', (_label, paidByOther, isMe, expected, _why) => {
    expect(buildShare({ isMe }).generatesDebt(paidByOther)).toBe(expected);
  });
});
