import { useMutation, useQueryClient } from '@tanstack/react-query'
import { type ReactNode, useState } from 'react'
import { ArtLayer, Choice, ErrorNote, Page } from '@/components/common'
import { Logo } from '@/components/shell'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api, type Profile, WEB } from '@/lib/api'
import { type Theme, useTheme } from '@/lib/hooks'

function ProfileForm({ profile, submit, children }: { profile: Profile; submit: string; children?: ReactNode }) {
  const client = useQueryClient()
  const [form, setForm] = useState(profile)
  const save = useMutation({
    mutationFn: () => api<Profile>('/profile', { method: 'PUT', body: { ...form, onboarded: true } }),
    onSuccess: (data) => {
      client.setQueryData(['profile'], data)
      client.invalidateQueries({ queryKey: ['progress'] })
    },
  })
  return (
    <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); save.mutate() }}>
      <div className="space-y-2">
        <Label htmlFor="ad">Adın</Label>
        <Input id="ad" value={form.name} maxLength={80} autoComplete="given-name" onChange={(e) => setForm({ ...form, name: e.target.value })} className="h-10" />
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium">Hangi modüldesin?</p>
        <div className="w-fit">
          <Choice label="Modül" value={form.level} onChange={(level) => setForm({ ...form, level })}
            options={[{ value: 'B1', label: 'M1 / B1' }, { value: 'B2', label: 'M2 / B2' }]} />
        </div>
        <p className="text-sm text-muted-foreground">İki seviyenin içeriği de her zaman açık; bu yalnızca nereden başlayacağını belirler.</p>
      </div>
      <div className="grid gap-6 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="tarih">Sınav tarihi (isteğe bağlı)</Label>
          <Input id="tarih" type="date" value={form.exam_date ?? ''} onChange={(e) => setForm({ ...form, exam_date: e.target.value || null })} className="h-10" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="hedef">Günlük hedef (soru + kart)</Label>
          <Input id="hedef" type="number" min={5} max={200} required value={form.daily_goal || ''} onChange={(e) => setForm({ ...form, daily_goal: Number(e.target.value) })} className="h-10" />
        </div>
      </div>
      {children}
      {save.error && <ErrorNote error={save.error} />}
      <div className="flex items-center gap-3">
        <Button type="submit" size="lg" disabled={save.isPending}>{submit}</Button>
        <span role="status" className="text-sm text-muted-foreground">{save.isSuccess && 'Kaydedildi'}</span>
      </div>
    </form>
  )
}

const Notice = () => (
  <>
    {WEB ? 'Yanıtların, yazıların ve ses kayıtların yalnızca bu tarayıcıda saklanır. Site verilerini temizlersen silinir.' : 'Yanıtların, yazıların ve ses kayıtların yalnızca bu bilgisayarda saklanır.'} PrepPass, Bahçeşehir Üniversitesi’nin resmî uygulaması değildir.
  </>
)

const PARTS = [
  ['Vocabulary, Reading, Use of English', '45 soru', '70 dk'],
  ['Listening', '15 soru', '30 dk'],
  ['Writing', '300-350 kelimelik essay', '70 dk'],
  ['Speaking', 'zarftan 2 konu', '4-6 dk'],
]

export function Onboarding({ profile }: { profile: Profile }) {
  return (
    <main className="grid min-h-dvh lg:grid-cols-2">
      <section className="relative isolate flex flex-col justify-between gap-24 p-4 sm:p-8 lg:m-4 lg:rounded-3xl lg:p-8">
        <ArtLayer art="bogaz" />
        <div className="glass glass-strong w-fit rounded-2xl px-4 py-2.5"><Logo /></div>
        <div className="glass glass-strong rounded-3xl p-6 sm:p-8">
          <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">Yeterlik sınavına, sınavın kendi biçimiyle hazırlan</h1>
          <table className="mt-8 w-full text-left">
            <caption className="mb-3 text-left text-muted-foreground">BAU İngilizce Yeterlik Sınavı bölümleri</caption>
            <tbody>
              {PARTS.map(([name, what, time]) => (
                <tr key={name} className="border-t align-top">
                  <th scope="row" lang="en" className="py-3 pr-4 font-medium">{name}</th>
                  <td className="py-3 pr-4 text-muted-foreground">{what}</td>
                  <td className="py-3 text-right whitespace-nowrap tabular-nums">{time}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-4 border-t pt-4 text-sm text-muted-foreground"><Notice /></p>
        </div>
      </section>
      <section className="flex items-center px-6 py-10 sm:px-12">
        <div className="panel mx-auto w-full max-w-lg p-6 sm:p-8">
          <h2 className="mb-6 text-xl font-semibold">Planını kur</h2>
          <ProfileForm profile={profile} submit="Çalışmaya başla" />
        </div>
      </section>
    </main>
  )
}

export function SettingsPage({ profile }: { profile: Profile }) {
  const { theme, setTheme } = useTheme()
  return (
    <Page title="Ayarlar">
      <div className="panel max-w-2xl p-6">
        <ProfileForm profile={profile} submit="Kaydet">
          <div className="space-y-2">
            <p className="text-sm font-medium">Tema</p>
            <div className="w-fit">
              <Choice<Theme> label="Tema" value={theme} onChange={setTheme}
                options={[{ value: 'light', label: 'Açık' }, { value: 'dark', label: 'Koyu' }, { value: 'system', label: 'Sistem' }]} />
            </div>
          </div>
        </ProfileForm>
        <p className="mt-6 border-t pt-4 text-sm text-muted-foreground"><Notice /></p>
      </div>
    </Page>
  )
}
