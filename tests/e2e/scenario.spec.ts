import { test } from '@playwright/test'

// Remaining issue #18 scenario pieces; each depends on UI that lands after this branch.
test.describe('main scenario (issue #18)', () => {
  test.fixme('teacher creates a class and receives a join code — needs the classes UI (feature/classes-ui)', async () => {})
  test.fixme('student joins the class with the join code — needs the join flow (feature/classes-ui, #18)', async () => {})
  test.fixme('teacher creates an assignment in the class — needs the assignments UI (feature/assignments)', async () => {})
  test.fixme('student uploads work to the assignment — needs the upload UI and object storage (#18 successor)', async () => {})
  test.fixme('teacher assigns the uploaded submission to a student — needs the submissions API (#18 successor)', async () => {})
  test.fixme('full main scenario: class → join → assignment → upload → assign — needs all of the above', async () => {})
})
