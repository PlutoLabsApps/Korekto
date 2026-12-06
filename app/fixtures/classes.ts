import type { ClassAssignment, ClassStudent, ClassSummary } from '../types/korekto'

export const classes: ClassSummary[] = [
  {
    id: '8a',
    name: '8. A',
    subject: 'Matematika',
    schoolYear: '2024/25',
    studentCount: 28,
    activeAssignments: 3,
    code: 'KOR-8A24',
    to: '/teacher/classes/8a',
  },
  {
    id: '7c',
    name: '7. C',
    subject: 'Matematika',
    schoolYear: '2024/25',
    studentCount: 26,
    activeAssignments: 2,
    code: 'KOR-7C11',
    to: '/teacher/classes/8a',
  },
  {
    id: '6b',
    name: '6. B',
    subject: 'Český jazyk',
    schoolYear: '2024/25',
    studentCount: 28,
    activeAssignments: 1,
    code: 'KOR-6B07',
    to: '/teacher/classes/8a',
  },
]

export const classStudents: ClassStudent[] = [
  {
    id: 'eliska-prochazkova',
    name: 'Eliška Procházková',
    initials: 'EP',
    submitted: 8,
    total: 8,
    average: 86,
  },
  { id: 'tomas-dvorak', name: 'Tomáš Dvořák', initials: 'TD', submitted: 7, total: 8, average: 72 },
  { id: 'anna-mala', name: 'Anna Malá', initials: 'AM', submitted: 8, total: 8, average: 91 },
  { id: 'petr-svoboda', name: 'Petr Svoboda', initials: 'PS', submitted: 6, total: 8, average: 68 },
  {
    id: 'lucie-kralova',
    name: 'Lucie Králová',
    initials: 'LK',
    submitted: 8,
    total: 8,
    average: 79,
  },
]

export const classAssignments: ClassAssignment[] = [
  {
    id: 'pythagorova-veta',
    title: 'Pythagorova věta – opakování',
    submitted: 24,
    total: 28,
    dateLabel: 'do 14. 3. 2025',
    statusLabel: 'do 14. 3.',
    tone: 'warning',
    to: '/teacher/assignments/pythagorova-veta',
  },
  {
    id: 'linearni-rovnice',
    title: 'Lineární rovnice',
    submitted: 19,
    total: 26,
    dateLabel: 'do 17. 3. 2025',
    statusLabel: 'do 17. 3.',
    tone: 'warning',
    to: '/teacher/assignments/pythagorova-veta',
  },
  {
    id: 'slovni-druhy',
    title: 'Slovní druhy',
    submitted: 28,
    total: 28,
    dateLabel: 'uzavřeno 10. 3. 2025',
    statusLabel: 'uzavřeno',
    tone: 'default',
  },
]

export const classDetail = {
  ...classes[0]!,
  students: classStudents,
  assignments: classAssignments,
  allStudentsLabel: 'Zobrazit všech 28 žáků',
}

export const classesFixture = {
  title: 'Moje třídy',
  subtitle: 'Spravujte třídy, žáky a přístupové kódy',
  classes,
  detail: classDetail,
}
