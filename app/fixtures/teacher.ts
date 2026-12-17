import type {
  AssignmentSummary,
  ReviewFixture,
  StatFixture,
  SubmissionSummary,
  UserFixture,
} from '../types/korekto'

export const teacherUser: UserFixture = {
  name: 'Jana Nováková',
  initials: 'JN',
  roleLabel: 'Učitelka',
}

export const teacherStats: StatFixture[] = [
  { label: 'Ke kontrole', value: 12, hint: 'čeká na vaše schválení' },
  { label: 'Zpracovává AI', value: 5, hint: 'probíhá hodnocení' },
  { label: 'Námitky', value: 2, hint: 'k vyřízení' },
  { label: 'Zveřejněno', value: 34, hint: 'tento týden' },
]

export const pendingReviews: SubmissionSummary[] = [
  {
    id: 'eliska-prochazkova',
    studentName: 'Eliška Procházková',
    initials: 'EP',
    assignmentTitle: 'Pythagorova věta',
    className: '8. A',
    points: 16,
    maxPoints: 20,
    status: 'review',
    statusLabel: 'Ke kontrole',
    tone: 'warning',
    submittedAt: '12. 3. 14:02',
    timeLabel: 'před 2 h',
    to: '/teacher/assignments/pythagorova-veta/review/eliska-prochazkova',
  },
  {
    id: 'tomas-dvorak',
    studentName: 'Tomáš Dvořák',
    initials: 'TD',
    assignmentTitle: 'Pythagorova věta',
    className: '8. A',
    points: 12,
    maxPoints: 20,
    status: 'review',
    statusLabel: 'Ke kontrole',
    tone: 'warning',
    submittedAt: '12. 3. 13:47',
    timeLabel: 'před 3 h',
  },
  {
    id: 'anna-mala',
    studentName: 'Anna Malá',
    initials: 'AM',
    assignmentTitle: 'Slovní druhy',
    className: '6. B',
    points: 18,
    maxPoints: 20,
    status: 'review',
    statusLabel: 'Ke kontrole',
    tone: 'warning',
    submittedAt: '11. 3. 20:15',
    timeLabel: 'včera',
  },
]

export const activeAssignments: AssignmentSummary[] = [
  {
    id: 'pythagorova-veta',
    title: 'Pythagorova věta',
    className: '8. A',
    kind: 'Test',
    dueLabel: 'do 14. 3.',
    dueDate: '14. 3. 2025',
    submitted: 24,
    total: 28,
    to: '/teacher/assignments/pythagorova-veta',
  },
  {
    id: 'linearni-rovnice',
    title: 'Lineární rovnice',
    className: '7. C',
    kind: 'Domácí úkol',
    dueLabel: 'do 17. 3.',
    dueDate: '17. 3. 2025',
    submitted: 19,
    total: 26,
  },
  {
    id: 'slovni-druhy',
    title: 'Slovní druhy',
    className: '6. B',
    kind: 'Test',
    dueLabel: 'uzavřeno',
    dueDate: '10. 3. 2025',
    submitted: 28,
    total: 28,
    closed: true,
  },
]

export const assignmentStats: StatFixture[] = [
  { label: 'Odevzdáno', value: '24 z 28', hint: '4 práce chybí' },
  { label: 'Vyhodnoceno AI', value: 22, hint: '2 se zpracovávají' },
  { label: 'Schváleno', value: 18, hint: 'z 22 návrhů' },
  { label: 'Zveřejněno', value: 12, hint: 'viditelné žákům' },
]

export const submissions: SubmissionSummary[] = [
  pendingReviews[0]!,
  pendingReviews[1]!,
  { ...pendingReviews[2]!, status: 'approved', statusLabel: 'Schváleno', tone: 'success' },
  {
    id: 'petr-svoboda',
    studentName: 'Petr Svoboda',
    initials: 'PS',
    assignmentTitle: 'Pythagorova věta',
    className: '8. A',
    points: 15,
    maxPoints: 20,
    status: 'approved',
    statusLabel: 'Schváleno',
    tone: 'success',
    submittedAt: '11. 3. 18:33',
  },
  {
    id: 'lucie-kralova',
    studentName: 'Lucie Králová',
    initials: 'LK',
    assignmentTitle: 'Pythagorova věta',
    className: '8. A',
    points: null,
    maxPoints: 20,
    status: 'processing',
    statusLabel: 'Zpracovává se',
    tone: 'default',
    submittedAt: '12. 3. 09:12',
  },
  {
    id: 'jan-horak',
    studentName: 'Jan Horák',
    initials: 'JH',
    assignmentTitle: 'Pythagorova věta',
    className: '8. A',
    points: 14,
    maxPoints: 20,
    status: 'published',
    statusLabel: 'Zveřejněno',
    tone: 'dark',
    submittedAt: '10. 3. 16:40',
  },
  {
    id: 'marie-cerna',
    studentName: 'Marie Černá',
    initials: 'MČ',
    assignmentTitle: 'Pythagorova věta',
    className: '8. A',
    points: 19,
    maxPoints: 20,
    status: 'published',
    statusLabel: 'Zveřejněno',
    tone: 'dark',
    submittedAt: '10. 3. 15:02',
  },
  {
    id: 'filip-novotny',
    studentName: 'Filip Novotný',
    initials: 'FN',
    assignmentTitle: 'Pythagorova věta',
    className: '8. A',
    points: null,
    maxPoints: 20,
    status: 'missing',
    statusLabel: 'Neodevzdal',
    tone: 'danger',
    submittedAt: null,
  },
]

export const reviewFixture: ReviewFixture = {
  ...pendingReviews[0]!,
  fileName: 'prochazkova_test.jpg',
  evaluatedAt: '12. 3. 14:05',
  model: 'GPT-5',
  feedback:
    'Správně jsi určila přeponu a odvěsny. V úloze 3 ti chybí odmocnění výsledku, proto je délka strany b nepřesná. Postup je ale správný a body za metodu přiznávám.',
  mobileFeedback:
    'Správně jsi určila přeponu a odvěsny. V úloze 3 chybí odmocnění, délka strany b je nepřesná.',
  uncertainties: [
    {
      title: 'Úloha 3 – nejisté znaménko u odmocniny',
      description: 'AI si není jistá přepisem, ověřte v originále.',
    },
    {
      title: 'Úloha 2 – přeškrtnutý výpočet',
      description: 'Zkontrolujte, zda hodnotit přeškrtnutou část.',
    },
  ],
}

export const teacherFixture = {
  user: teacherUser,
  dashboard: {
    greeting: 'Dobré odpoledne, Jano',
    dateLabel: 'Pátek 14. března',
    stats: teacherStats,
    pendingReviews,
    activeAssignments,
  },
  assignment: {
    title: 'Pythagorova věta – opakování',
    kind: 'Test',
    className: '8. A',
    maxPoints: 20,
    dueDate: '14. 3. 2025',
    stats: assignmentStats,
    submissions,
  },
  review: reviewFixture,
}
