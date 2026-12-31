import { type DomainException } from '@common/exceptions/domain.exception';

import { buildOccasion } from './__tests__/occasion.factory';
import { Occasion } from './occasion.entity';

describe('Occasion', () => {
  describe('assertDatesAreOrdered', () => {
    it.each([
      ['both null', null, null],
      ['only a start', '2026-12-20', null],
      ['only an end', null, '2026-12-24'],
      ['ordered', '2026-12-20', '2026-12-24'],
      ['same day', '2026-12-20', '2026-12-20'],
    ])('accepts %s', (_label, start, end) => {
      expect(() => Occasion.assertDatesAreOrdered(start, end)).not.toThrow();
    });

    it('rejects an end before the start', () => {
      // Without this guard the CHECK constraint fires and the user gets a 500
      // for ordinary input.
      let err: DomainException | undefined;
      try {
        Occasion.assertDatesAreOrdered('2026-12-24', '2026-12-20');
      } catch (caught) {
        err = caught as DomainException;
      }
      expect(err?.code).toBe('OCCASION_DATES_OUT_OF_ORDER');
      expect(err?.errorCode).toBe('OCCS_011');
    });

    it('compares across year and month boundaries', () => {
      // Lexicographic order == chronological order, but only because the format
      // is zero-padded `YYYY-MM-DD`. These are the cases a naive comparison of
      // `'2026-9-5'`-style strings would get wrong.
      expect(() => Occasion.assertDatesAreOrdered('2026-12-31', '2027-01-01')).not.toThrow();
      expect(() => Occasion.assertDatesAreOrdered('2026-09-05', '2026-10-01')).not.toThrow();
      expect(() => Occasion.assertDatesAreOrdered('2027-01-01', '2026-12-31')).toThrow();
    });
  });

  describe('update', () => {
    it('leaves a field alone when the change is undefined', () => {
      const occasion = buildOccasion({ name: 'Cusco 2026', notes: 'Cuatro días' });
      occasion.update({ name: 'Cusco 2027' });
      expect(occasion.name).toBe('Cusco 2027');
      expect(occasion.notes).toBe('Cuatro días');
    });

    it('clears a nullable field when the change is explicitly null', () => {
      const occasion = buildOccasion({ notes: 'Cuatro días', endDate: '2026-12-24' });
      occasion.update({ notes: null, endDate: null });
      expect(occasion.notes).toBeNull();
      expect(occasion.endDate).toBeNull();
    });

    it('validates the merged dates, not just the ones being changed', () => {
      // Moving only `endDate` has to be checked against the STORED `startDate`
      // — the pair cannot be validated field by field.
      const occasion = buildOccasion({ startDate: '2026-12-20', endDate: '2026-12-24' });
      expect(() => occasion.update({ endDate: '2026-12-19' })).toThrow();
    });

    it('bumps updatedAt', () => {
      const occasion = buildOccasion({ updatedAt: new Date('2020-01-01T00:00:00.000Z') });
      occasion.update({ name: 'Otro' });
      expect(occasion.updatedAt.getTime()).toBeGreaterThan(new Date('2020-01-01').getTime());
    });
  });
});
