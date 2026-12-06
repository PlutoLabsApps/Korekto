import type {
  HistoryFixture,
  ObjectionFixture,
  StudentResult,
  StudentResultDetail,
  UserFixture,
} from '../types/korekto'

export const studentUser: UserFixture = {
  name: 'Eliška Procházková',
  initials: 'EP',
  roleLabel: 'Žákyně',
}

export const studentResults: StudentResult[] = [
  {
    id: 'pythagorova-veta',
    title: 'Pythagorova věta – opakování',
    subject: 'Matematika',
    className: '8. A',
    date: '12. 3. 2025',
    shortDate: '12. 3.',
    points: 16,
    maxPoints: 20,
    status: 'published',
    statusLabel: 'Zveřejněno',
    tone: 'success',
    isNew: true,
    to: '/student/results/pythagorova-veta',
  },
  {
    id: 'slovni-druhy',
    title: 'Slovní druhy – procvičování',
    subject: 'Český jazyk',
    className: '8. A',
    date: '8. 3. 2025',
    shortDate: '8. 3.',
    points: 18,
    maxPoints: 20,
    status: 'published',
    statusLabel: 'Zveřejněno',
    tone: 'success',
    isNew: true,
  },
  {
    id: 'linearni-rovnice',
    title: 'Lineární rovnice',
    subject: 'Matematika',
    className: '8. A',
    date: '3. 3. 2025',
    shortDate: '3. 3.',
    points: 14,
    maxPoints: 20,
    status: 'objection',
    statusLabel: 'Námitka podána',
    tone: 'warning',
  },
  {
    id: 'present-perfect',
    title: 'Present perfect',
    subject: 'Angličtina',
    className: '8. A',
    date: '28. 2. 2025',
    shortDate: '28. 2.',
    points: 19,
    maxPoints: 20,
    status: 'published',
    statusLabel: 'Zveřejněno',
    tone: 'success',
  },
  {
    id: 'elektricky-proud',
    title: 'Elektrický proud',
    subject: 'Fyzika',
    className: '8. A',
    date: '20. 2. 2025',
    shortDate: '20. 2.',
    points: 11,
    maxPoints: 20,
    status: 'published',
    statusLabel: 'Zveřejněno',
    tone: 'success',
  },
]

export const newResults = studentResults.filter((result) => result.isNew)

export const mobileResultLinks: Partial<Record<string, string>> = {
  'slovni-druhy': '/student/results/pythagorova-veta',
}

export const objectionFixture: ObjectionFixture = {
  title: 'Lineární rovnice',
  date: '4. 3.',
  statusLabel: 'Vyřizuje se',
  text: 'Žádost o přehodnocení úlohy 2, postup byl správně.',
  note: 'Učitelka námitku posoudí a odpověď se zobrazí zde.',
}

export const resultHistory: HistoryFixture[] = [
  { title: 'Výsledek zveřejněn', date: '13. 3. 2025, 09:41', current: true },
  { title: 'Schváleno učitelkou', date: '13. 3. 2025, 09:38' },
  { title: 'Vyhodnoceno AI', date: '12. 3. 2025, 14:05' },
]

export const studentResultDetail: StudentResultDetail = {
  ...studentResults[0]!,
  fileName: 'prochazkova_test.jpg',
  publishedAt: '13. 3. 2025',
  feedback:
    'Správně jsi určila přeponu a odvěsny. V úloze 3 ti chybí odmocnění výsledku, proto je délka strany b nepřesná. Postup je ale správný a body za metodu přiznávám.',
  mobileFeedback:
    'Správně jsi určila přeponu a odvěsny. V úloze 3 chybí odmocnění, délka strany b je nepřesná.',
  verifiedBy: 'Jana Nováková',
  history: resultHistory,
}

export const studentFixture = {
  user: studentUser,
  greeting: 'Ahoj, Eliško',
  newResults,
  results: studentResults,
  mobileResultLinks,
  objection: objectionFixture,
  resultDetail: studentResultDetail,
}
