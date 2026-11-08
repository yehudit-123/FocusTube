/**
 * FocusTube - every UI primitive on one page, to review the look in both themes
 * before screens start using them. Dev only; sample data, no API calls.
 */

import React, { useState } from 'react';
import { BarChart3, BookOpen, Clock, History, Plus, Search, Settings, Trash2, Users, Video } from 'lucide-react';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  Checkbox,
  ConfirmDialog,
  CountBadge,
  DrillDownHeader,
  EmptyState,
  FilterChips,
  FormField,
  IconButton,
  ListDetailLayout,
  LoadingState,
  MetaList,
  Modal,
  PageHeader,
  ScoreBar,
  ScoreValue,
  SearchInput,
  Section,
  SegmentedControl,
  Select,
  SelectableListItem,
  StatTile,
  TabPanel,
  Tabs,
  Textarea,
  TextInput,
  ThemeSwitcher,
  Tooltip,
  VideoStatusBadge,
} from '../components/ui';

const Block: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <Card as="section" className="space-y-4">
    <h2 className="text-heading text-ink">{title}</h2>
    {children}
  </Card>
);

export const UiPreview: React.FC = () => {
  const [tab, setTab] = useState<'videos' | 'students' | 'stats'>('videos');
  const [mode, setMode] = useState<'student' | 'video' | null>(null);
  const [chip, setChip] = useState('הכל');
  const [selected, setSelected] = useState(0);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [liveScore, setLiveScore] = useState(0.72);

  return (
    <div className="mx-auto max-w-[1200px] space-y-6 p-4 sm:p-8">
      <PageHeader
        icon={Settings}
        title="תצוגת רכיבים"
        description="כל רכיבי הממשק החדשים במקום אחד, לבדיקה בערכת הצבעים הבהירה והכהה."
        actions={
          <>
            <Button variant="secondary" icon={Search}>פעולה משנית</Button>
            <Button icon={Plus}>פעולה ראשית</Button>
          </>
        }
      />

      <Block title="ערכת צבעים">
        <div className="grid gap-4 sm:grid-cols-2">
          <ThemeSwitcher />
          <div className="flex items-start gap-4 rounded-card bg-sidebar p-4">
            <div className="flex-1"><ThemeSwitcher onSidebar /></div>
            <ThemeSwitcher onSidebar compact />
          </div>
        </div>
      </Block>

      <Block title="כפתורים">
        <div className="flex flex-wrap items-center gap-2">
          <Button icon={Plus}>ראשי</Button>
          <Button variant="secondary">משני</Button>
          <Button variant="ghost">שקוף</Button>
          <Button variant="danger" icon={Trash2}>מחיקה</Button>
          <Button loading>שומר...</Button>
          <Button disabled>לא זמין</Button>
          <Button size="sm" variant="secondary">קטן</Button>
          <Button size="lg">גדול</Button>
          <IconButton icon={Settings} label="הגדרות" />
          <Tooltip label="טקסט עזרה שמופיע גם במקלדת">
            <Button variant="secondary">עם tooltip</Button>
          </Tooltip>
        </div>
      </Block>

      <Block title="תגיות וציונים">
        <div className="flex flex-wrap gap-2">
          {(['ready', 'processing', 'questions_failed', 'deleted', 'removed'] as const).map((s) => (
            <VideoStatusBadge key={s} status={s} />
          ))}
          <Badge tone="warning" icon={Clock}>ממתין לאישור</Badge>
          <Badge tone="accent">כיתת מורה</Badge>
          <CountBadge count={3} label="3 בקשות הצטרפות" />
          <span className="rounded-full bg-sidebar p-2"><CountBadge count={2} label="2 בקשות" onSidebar /></span>
        </div>
        <div className="flex flex-wrap items-end gap-6">
          {[0.82, 0.65, 0.41, null].map((s, i) => <ScoreValue key={i} score={s} />)}
          <ScoreValue score={liveScore} size="xl" />
        </div>
        <ScoreBar score={liveScore} />
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={liveScore}
          onChange={(e) => setLiveScore(Number(e.target.value))}
          aria-label="ציון לדוגמה"
          className="w-full accent-primary"
        />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatTile icon={Users} label="תלמידים שצפו" value="4 / 6" />
          <StatTile icon={BarChart3} label="סה״כ סשנים" value={18} />
          <StatTile icon={Clock} label="זמן צפייה כולל" value="2 ש׳ 14 דק׳" />
          <StatTile icon={History} label="ממוצע" value={<ScoreValue score={0.71} size="sm" />} />
        </div>
      </Block>

      <Block title="טאבים, מתג ומסננים">
        <Tabs
          idPrefix="preview"
          ariaLabel="לשוניות הכיתה"
          activeId={tab}
          onChange={setTab}
          tabs={[
            { id: 'videos', label: 'סרטונים', icon: Video },
            { id: 'students', label: 'תלמידים', icon: Users, badge: 2, badgeLabel: '2 בקשות הצטרפות' },
            { id: 'stats', label: 'נתוני צפייה', icon: BarChart3 },
          ]}
          endSlot={<Button size="sm" variant="ghost">מיון</Button>}
        />
        <TabPanel idPrefix="preview" id={tab} className="space-y-3">
          <p className="text-small text-ink-muted">שורת עזרה ללשונית: {tab}</p>
          <SegmentedControl
            ariaLabel="תצוגת נתוני צפייה"
            value={mode}
            onChange={(id) => setMode((m) => (m === id ? null : id))}
            options={[
              { id: 'student', label: 'לפי תלמיד', description: 'בחרו תלמיד כדי לראות את נתוניו בכל הסרטונים', icon: Users },
              { id: 'video', label: 'לפי סרטון', description: 'בחרו סרטון כדי לראות את נתוני כל התלמידים בו', icon: Video },
            ]}
          />
          <FilterChips ariaLabel="קטגוריות" options={['הכל', 'מתמטיקה', 'מדעים', 'שפות']} value={chip} onChange={setChip} />
        </TabPanel>
      </Block>

      <Block title="רשימה ופרטים">
        <ListDetailLayout
          listLabel="סשנים"
          detailLabel="פרטי הסשן"
          list={
            <div className="space-y-2">
              {['מבוא לאלגברה', 'חוקי ניוטון', 'היסטוריה של הדפוס'].map((t, i) => (
                <SelectableListItem
                  key={t}
                  title={t}
                  meta="3 בנוב׳ 2026, 18:40"
                  badges={<ScoreValue score={[0.81, 0.62, 0.44][i]} size="sm" />}
                  selected={selected === i}
                  onSelect={() => setSelected(i)}
                />
              ))}
            </div>
          }
          detail={
            <Card className="space-y-5">
              <DrillDownHeader title="מבוא לאלגברה" subtitle="פרטי סשן" onBack={() => setSelected(0)} media={<Avatar name="נועה לוי" />} />
              <Section title="פרטים">
                <MetaList items={[{ label: 'תאריך', value: '3 בנוב׳ 2026' }, { label: 'מדידות', value: 214 }]} />
              </Section>
              <Section title="אירועי עצירה" count={3} actions={<Button size="sm" variant="secondary" icon={Plus}>הוסף</Button>}>
                <Alert tone="success" title="נענה נכון">מה פתרון המשוואה 2x = 6?</Alert>
                <Alert tone="danger" title="תשובה שגויה">מהו החוק השני של ניוטון?</Alert>
              </Section>
            </Card>
          }
        />
      </Block>

      <Block title="טפסים">
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="שם הכיתה" htmlFor="pv-name" hint="לדוגמה: מתמטיקה 5 יח״ל" required>
            <TextInput id="pv-name" placeholder="שם הכיתה" required />
          </FormField>
          <FormField label="קוד כיתה" htmlFor="pv-code" error="קוד הכיתה אינו קיים במערכת">
            <TextInput id="pv-code" dir="ltr" defaultValue="ABC123" invalid />
          </FormField>
          <FormField label="קטגוריה" htmlFor="pv-cat">
            <Select id="pv-cat" defaultValue="אחר">
              {['מתמטיקה', 'מדעים', 'אחר'].map((c) => <option key={c}>{c}</option>)}
            </Select>
          </FormField>
          <FormField label="אימיילים של תלמידים" htmlFor="pv-emails">
            <Textarea id="pv-emails" rows={2} dir="ltr" />
          </FormField>
          <SearchInput label="חיפוש סרטון" placeholder="חיפוש לפי כותרת או נושא..." />
          <Checkbox label="אני מאשר/ת את שיתוף נתוני הריכוז עם המורה בכיתה זו" />
        </div>
      </Block>

      <Block title="מצבים">
        <Alert tone="info">המצלמה משמשת למדידת ריכוז בלבד.</Alert>
        <Alert tone="warning" title="סרטון במצב ״פגום״">מדידת הריכוז פועלת כרגיל.</Alert>
        <LoadingState label="טוען את ספריית הסרטונים..." minHeight="min-h-32" />
        <EmptyState icon={BookOpen} title="לא נמצאו סרטונים" description="נסו לשנות את הסינון או הוסיפו סרטון חדש." action={<Button icon={Plus}>הוסף סרטון</Button>} />
      </Block>

      <Block title="חלונות">
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setIsModalOpen(true)}>פתח חלון</Button>
          <Button variant="danger" onClick={() => setIsConfirmOpen(true)}>פתח אישור מחיקה</Button>
        </div>
        <Modal
          isOpen={isModalOpen}
          title="הוספת סרטון YouTube"
          description="הדביקו קישור לסרטון"
          onClose={() => setIsModalOpen(false)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setIsModalOpen(false)}>ביטול</Button>
              <Button onClick={() => setIsModalOpen(false)}>הוסף</Button>
            </>
          }
        >
          <FormField label="קישור לסרטון" htmlFor="pv-url">
            <TextInput id="pv-url" dir="ltr" />
          </FormField>
        </Modal>
        <ConfirmDialog
          isOpen={isConfirmOpen}
          title="מחיקה לצמיתות מהכיתה"
          body={<><p>הסרטון יוסר מהכיתה לצמיתות.</p><p className="font-bold text-danger">לא ניתן לבטל פעולה זו.</p></>}
          confirmLabel="מחק לצמיתות"
          onConfirm={() => setIsConfirmOpen(false)}
          onCancel={() => setIsConfirmOpen(false)}
        />
      </Block>

      <Block title="מסגרת מדיה (כהה בשתי הערכות)">
        <div className="flex aspect-video max-w-md items-center justify-center rounded-dialog bg-media text-on-media">
          <span className="rounded-field bg-media-overlay px-3 py-1.5 text-small">לא זוהו פנים</span>
        </div>
      </Block>
    </div>
  );
};
