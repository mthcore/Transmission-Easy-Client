/** Highest first, as listed in the menus; 0 is a file that is not downloaded */
export const FILE_PRIORITIES = [
  { level: 3, lang: 'MF_HIGH' },
  { level: 2, lang: 'MF_NORMAL' },
  { level: 1, lang: 'MF_LOW' },
];

export const FILE_LEVELS = [...FILE_PRIORITIES, { level: 0, lang: 'MF_DONT' }];
