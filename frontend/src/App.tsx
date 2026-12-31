import { useQuery } from '@tanstack/react-query'
import { Loaded } from '@/components/common'
import { Shell } from '@/components/shell'
import { api, type Profile } from '@/lib/api'
import { Curriculum } from '@/pages/curriculum'
import { Dashboard } from '@/pages/dashboard'
import { ExamList } from '@/pages/exam-list'
import { ExamRoom } from '@/pages/exam-room'
import { GrammarList, GrammarTopic } from '@/pages/grammar'
import { PassageList } from '@/pages/passages'
import { Practice } from '@/pages/practice'
import { Onboarding, SettingsPage } from '@/pages/profile'
import { SpeakingExam, SpeakingList, SpeakingTopic } from '@/pages/speaking'
import { FlashcardReview, VocabularyList, VocabularyUnit } from '@/pages/vocabulary'
import { WritingEditor, WritingList } from '@/pages/writing'
import { Navigate, Route, Routes } from 'react-router'

export default function App() {
  const profile = useQuery({ queryKey: ['profile'], queryFn: () => api<Profile>('/profile') })
  if (!profile.data) return <main className="mx-auto max-w-xl p-8"><Loaded query={profile}>{() => null}</Loaded></main>
  if (!profile.data.onboarded) return <Onboarding profile={profile.data} />
  return (
    <Routes>
      {/* Sınav salonu menüsüz açılır, dikkat dağılmasın */}
      <Route path="/deneme/:attemptId" element={<ExamRoom />} />
      <Route element={<Shell />}>
        <Route index element={<Dashboard profile={profile.data} />} />
        <Route path="/mufredat" element={<Curriculum level={profile.data.level} />} />
        <Route path="/grammar" element={<GrammarList />} />
        <Route path="/grammar/:id" element={<GrammarTopic />} />
        <Route path="/vocabulary" element={<VocabularyList level={profile.data.level} />} />
        <Route path="/vocabulary/tekrar" element={<FlashcardReview />} />
        <Route path="/vocabulary/:id" element={<VocabularyUnit />} />
        <Route path="/reading" element={<PassageList mode="reading" />} />
        <Route path="/listening" element={<PassageList mode="listening" />} />
        <Route path="/pratik" element={<Practice />} />
        <Route path="/writing" element={<WritingList />} />
        <Route path="/writing/:id" element={<WritingEditor />} />
        <Route path="/speaking" element={<SpeakingList />} />
        <Route path="/speaking/sinav" element={<SpeakingExam />} />
        <Route path="/speaking/:id" element={<SpeakingTopic />} />
        <Route path="/deneme" element={<ExamList />} />
        <Route path="/ayarlar" element={<SettingsPage profile={profile.data} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
