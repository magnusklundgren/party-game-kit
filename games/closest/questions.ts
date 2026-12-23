import type { Text } from '../../kit/contract.ts';

export interface Question {
  text: Text;
  unit: Text;
  answer: number;
}

const none: Text = { en: '', da: '' };

export const questions: Question[] = [
  {
    text: { en: 'How many bones does an adult human have?', da: 'Hvor mange knogler har et voksent menneske?' },
    unit: { en: 'bones', da: 'knogler' },
    answer: 206,
  },
  {
    text: { en: 'How many minutes are there in a week?', da: 'Hvor mange minutter er der på en uge?' },
    unit: { en: 'minutes', da: 'minutter' },
    answer: 10_080,
  },
  {
    text: { en: 'How many keys does a standard piano have?', da: 'Hvor mange tangenter har et almindeligt klaver?' },
    unit: { en: 'keys', da: 'tangenter' },
    answer: 88,
  },
  {
    text: { en: 'In which year did the first person walk on the Moon?', da: 'I hvilket år gik det første menneske på Månen?' },
    unit: none,
    answer: 1969,
  },
  {
    text: {
      en: 'How many squares of any size are there on a chessboard?',
      da: 'Hvor mange kvadrater, store som små, er der på et skakbræt?',
    },
    unit: { en: 'squares', da: 'kvadrater' },
    answer: 204,
  },
];
