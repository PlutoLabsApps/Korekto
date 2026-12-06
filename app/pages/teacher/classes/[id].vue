<script setup lang="ts">
import AppShell from '../../../components/app/AppShell.vue'
import AppSectionHeader from '../../../components/app/AppSectionHeader.vue'
import ClassAssignmentList from '../../../components/classes/ClassAssignmentList.vue'
import ClassInviteCard from '../../../components/classes/ClassInviteCard.vue'
import StudentTable from '../../../components/classes/StudentTable.vue'
import KButton from '../../../components/ui/KButton.vue'
import { classDetail } from '../../../fixtures/classes'

useHead({ title: `${classDetail.name} | Korekto` })
</script>

<template>
  <AppShell
    role="teacher"
    :title="classDetail.name"
    :mobile-subtitle="`${classDetail.subject} · ${classDetail.schoolYear} · ${classDetail.studentCount} žáků`"
    back-to="/teacher/classes"
    back-label="Zpět na třídy"
    variant="class"
  >
    <h1 class="sr-only lg:hidden">{{ classDetail.name }}</h1>
    <div
      class="flex flex-col gap-4 px-4 pt-1 pb-3 lg:flex-row lg:items-start lg:gap-6 lg:px-8 lg:py-7"
    >
      <aside class="flex w-full flex-col gap-4 lg:w-[360px] lg:shrink-0">
        <section
          class="hidden flex-col gap-2.5 rounded-lg border border-border-default bg-surface-primary p-5 lg:flex"
        >
          <h1 class="text-h2 text-text-primary">{{ classDetail.name }}</h1>
          <p class="text-small">
            {{ classDetail.subject }} · školní rok {{ classDetail.schoolYear }} ·
            {{ classDetail.studentCount }} žáků
          </p>
          <div class="flex gap-2 pt-1.5">
            <KButton kind="secondary" size="sm">Upravit třídu</KButton>
            <KButton kind="ghost" size="sm">Archivovat</KButton>
          </div>
        </section>
        <ClassInviteCard :code="classDetail.code" />
      </aside>

      <div class="flex min-w-0 flex-1 flex-col gap-4 lg:gap-6">
        <section class="flex flex-col gap-3" aria-labelledby="class-students-title">
          <AppSectionHeader id="class-students-title" title="Žáci">
            <KButton kind="secondary" size="sm">Pozvat žáka</KButton>
          </AppSectionHeader>
          <StudentTable
            :students="classDetail.students"
            :all-students-label="classDetail.allStudentsLabel"
          />
        </section>

        <section class="flex flex-col gap-3" aria-labelledby="class-assignments-title">
          <AppSectionHeader id="class-assignments-title" title="Zadání ve třídě" />
          <ClassAssignmentList :assignments="classDetail.assignments" />
        </section>
      </div>
    </div>
  </AppShell>
</template>
