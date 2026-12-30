import React, { useMemo, useState, useEffect, useRef } from 'react';
import {
  BookOpen,
  CalendarClock,
  Check,
  CheckSquare,
  Edit3,
  Eye,
  FilePlus2,
  Folder,
  Hash,
  Link2,
  Network,
  Pin,
  Plus,
  Search,
  SplitSquareHorizontal,
  Square,
  Trash2,
} from 'lucide-react';
import type { VaultNoteItem, VaultTaskItem, VaultTaskPriority } from '../types/agent';

interface ObsidianVaultViewProps {
  notes: VaultNoteItem[];
  tasks: VaultTaskItem[];
  selectedNoteId?: string | null;
  onSelectNoteId?: (noteId: string | null) => void;
  onSaveNote: (note: {
    id?: string;
    title: string;
    folder: string;
    content: string;
    pinned?: boolean;
    source?: 'manual' | 'chat' | 'scheduler' | 'workspace';
  }) => Promise<VaultNoteItem | null>;
  onDeleteNote: (noteId: string) => Promise<void>;
  onSaveTask: (task: {
    id?: string;
    title: string;
    completed?: boolean;
    priority?: VaultTaskPriority;
    noteId?: string;
    tags?: string[];
  }) => Promise<VaultTaskItem | null>;
  onDeleteTask: (taskId: string) => Promise<void>;
  onScheduleTaskFromVault: (title: string, objective: string) => void;
}

const FOLDERS = ['Todas', 'Notas', 'Projetos', 'Relatórios'] as const;

export const ObsidianVaultView: React.FC<ObsidianVaultViewProps> = ({
  notes,
  tasks,
  selectedNoteId: externalSelectedNoteId,
  onSelectNoteId,
  onSaveNote,
  onDeleteNote,
  onSaveTask,
  onDeleteTask,
  onScheduleTaskFromVault,
}) => {
  const [internalSelectedId, setInternalSelectedId] = useState<string | null>(null);
  const selectedId =
    externalSelectedNoteId !== undefined ? externalSelectedNoteId : internalSelectedId;
  const setSelectedId = (id: string | null) => {
    setInternalSelectedId(id);
    onSelectNoteId?.(id);
  };

  const [searchQuery, setSearchQuery] = useState('');
  const [activeFolder, setActiveFolder] = useState<string>('Todas');
  const [activeTag, setActiveTag] = useState<string>('');
  const [editorMode, setEditorMode] = useState<'split' | 'edit' | 'read'>('split');
  const [rightTab, setRightTab] = useState<'graph' | 'tasks'>('graph');
  const [mobilePane, setMobilePane] = useState<'list' | 'editor' | 'context'>('editor');

  // Draft state for active note
  const [draftTitle, setDraftTitle] = useState('');
  const [draftFolder, setDraftFolder] = useState('Notas');
  const [draftContent, setDraftContent] = useState('');
  const [draftPinned, setDraftPinned] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [confirmDeleteNoteId, setConfirmDeleteNoteId] = useState<string | null>(null);

  // Wikilink autocomplete state
  const [wikiSuggestQuery, setWikiSuggestQuery] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Task creation state
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskPriority, setNewTaskPriority] = useState<VaultTaskPriority>('medium');
  const [taskFilter, setTaskFilter] = useState<'all' | 'pending' | 'completed'>('all');

  // Select first note automatically on mount or when list arrives
  useEffect(() => {
    if (notes.length === 0) {
      if (selectedId) setSelectedId(null);
      return;
    }
    if (!selectedId || !notes.some((n) => n.id === selectedId)) {
      setSelectedId(notes[0].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notes]);

  const activeNote = useMemo(
    () => notes.find((n) => n.id === selectedId) || null,
    [notes, selectedId]
  );

  useEffect(() => {
    if (activeNote) {
      setDraftTitle(activeNote.title);
      setDraftFolder(activeNote.folder || 'Notas');
      setDraftContent(activeNote.content);
      setDraftPinned(Boolean(activeNote.pinned));
      setIsDirty(false);
      setConfirmDeleteNoteId(null);
    } else {
      setDraftTitle('');
      setDraftFolder('Notas');
      setDraftContent('');
      setDraftPinned(false);
      setIsDirty(false);
    }
  }, [activeNote?.id, activeNote?.updatedAtMs]);

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const n of notes) {
      for (const t of n.tags || []) {
        const clean = t.toLowerCase();
        counts.set(clean, (counts.get(clean) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 14);
  }, [notes]);

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notes.filter((n) => {
      if (activeFolder !== 'Todas' && n.folder.toLowerCase() !== activeFolder.toLowerCase()) {
        return false;
      }
      if (activeTag && !n.tags.some((t) => t.toLowerCase() === activeTag.toLowerCase())) {
        return false;
      }
      if (q) {
        return (
          n.title.toLowerCase().includes(q) ||
          n.content.toLowerCase().includes(q) ||
          n.tags.some((t) => t.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [notes, activeFolder, activeTag, searchQuery]);

  const backlinks = useMemo(() => {
    if (!activeNote) return [];
    const targetTitle = activeNote.title.trim().toLowerCase();
    return notes.filter(
      (n) =>
        n.id !== activeNote.id &&
        (n.links || []).some((l) => l.trim().toLowerCase() === targetTitle)
    );
  }, [notes, activeNote]);

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (taskFilter === 'pending') return !t.completed;
      if (taskFilter === 'completed') return t.completed;
      return true;
    });
  }, [tasks, taskFilter]);

  const handleSaveCurrent = async () => {
    if (!activeNote) return;
    setIsSaving(true);
    try {
      await onSaveNote({
        id: activeNote.id,
        title: draftTitle.trim() || 'Nota Sem Título',
        folder: draftFolder || 'Notas',
        content: draftContent,
        pinned: draftPinned,
        source: activeNote.source || 'manual',
      });
      setIsDirty(false);
    } finally {
      setIsSaving(false);
    }
  };

  const handleCreateNewNote = async (presetTitle?: string) => {
    const title = presetTitle?.trim() || `Nova Nota ${notes.length + 1}`;
    const created = await onSaveNote({
      title,
      folder: activeFolder === 'Todas' ? 'Notas' : activeFolder,
      content: `# ${title}\n\nEscreve aqui as tuas ideias, ligações \`[[Nota]]\` ou etiquetas \`#projeto\`.\n\n- [ ] Próximo passo`,
      source: 'manual',
    });
    if (created) {
      setSelectedId(created.id);
      setMobilePane('editor');
    }
  };

  const handleOpenOrCreateWikiLink = async (linkTitle: string) => {
    const clean = linkTitle.trim();
    if (!clean) return;
    const match = notes.find((n) => n.title.trim().toLowerCase() === clean.toLowerCase());
    if (match) {
      setSelectedId(match.id);
      setMobilePane('editor');
      return;
    }
    await handleCreateNewNote(clean);
  };

  const handleContentChange = (val: string) => {
    setDraftContent(val);
    setIsDirty(true);

    const ta = textareaRef.current;
    if (!ta) return;
    const cursor = ta.selectionStart || 0;
    const before = val.slice(0, cursor);
    const match = before.match(/\[\[([^[\]\n]{0,40})$/);
    if (match) {
      setWikiSuggestQuery(match[1]);
    } else {
      setWikiSuggestQuery(null);
    }
  };

  const handleInsertWikiSuggestion = (title: string) => {
    const ta = textareaRef.current;
    if (!ta) return;
    const cursor = ta.selectionStart || draftContent.length;
    const before = draftContent.slice(0, cursor);
    const after = draftContent.slice(cursor);
    const replacedBefore = before.replace(/\[\[([^[\]\n]{0,40})$/, `[[${title}]]`);
    const nextVal = replacedBefore + after;
    setDraftContent(nextVal);
    setIsDirty(true);
    setWikiSuggestQuery(null);
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(replacedBefore.length, replacedBefore.length);
    });
  };

  const wikiSuggestions = useMemo(() => {
    if (wikiSuggestQuery === null) return [];
    const q = wikiSuggestQuery.trim().toLowerCase();
    return notes
      .filter((n) => n.id !== activeNote?.id && (!q || n.title.toLowerCase().includes(q)))
      .slice(0, 6);
  }, [wikiSuggestQuery, notes, activeNote?.id]);

  const handleToggleMarkdownCheckbox = async (lineIndex: number) => {
    const lines = draftContent.split('\n');
    const line = lines[lineIndex];
    if (typeof line !== 'string') return;
    if (/^\s*-\s+\[\s\]\s+/.test(line)) {
      lines[lineIndex] = line.replace(/^(\s*-\s+\[)\s(\]\s+)/, '$1x$2');
    } else if (/^\s*-\s+\[[xX]\]\s+/.test(line)) {
      lines[lineIndex] = line.replace(/^(\s*-\s+\[)[xX](\]\s+)/, '$1 $2');
    } else {
      return;
    }
    const nextContent = lines.join('\n');
    setDraftContent(nextContent);
    if (activeNote) {
      await onSaveNote({
        id: activeNote.id,
        title: draftTitle.trim() || activeNote.title,
        folder: draftFolder,
        content: nextContent,
        pinned: draftPinned,
        source: activeNote.source || 'manual',
      });
      setIsDirty(false);
    }
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTaskTitle.trim();
    if (!title) return;
    await onSaveTask({
      title,
      priority: newTaskPriority,
      noteId: activeNote?.id,
      tags: activeNote?.tags?.slice(0, 3) || [],
    });
    setNewTaskTitle('');
  };

  // Interactive SVG Graph geometry (up to 16 notes for legibility)
  const graphLayout = useMemo(() => {
    const subset = notes.slice(0, 16);
    const width = 280;
    const height = 220;
    const cx = width / 2;
    const cy = height / 2;
    const radius = Math.min(cx, cy) - 34;

    const positions = new Map<string, { x: number; y: number; note: VaultNoteItem }>();
    subset.forEach((n, idx) => {
      if (n.id === activeNote?.id) {
        positions.set(n.id, { x: cx, y: cy, note: n });
      } else {
        const angle = (idx / Math.max(1, subset.length)) * Math.PI * 2 - Math.PI / 2;
        positions.set(n.id, {
          x: cx + Math.cos(angle) * radius,
          y: cy + Math.sin(angle) * radius,
          note: n,
        });
      }
    });

    const titleToId = new Map<string, string>();
    for (const n of subset) {
      titleToId.set(n.title.trim().toLowerCase(), n.id);
    }

    const edges: Array<{ from: string; to: string; key: string }> = [];
    for (const n of subset) {
      for (const link of n.links || []) {
        const targetId = titleToId.get(link.trim().toLowerCase());
        if (targetId && targetId !== n.id) {
          edges.push({ from: n.id, to: targetId, key: `${n.id}->${targetId}` });
        }
      }
    }

    return { width, height, positions, edges };
  }, [notes, activeNote?.id]);

  const renderInlineMarkdown = (text: string) => {
    const tokenRegex = /(\[\[[^[\]]+\]\]|\*\*[^*]+\*\*|`[^`]+`|#[a-zA-Z0-9áàâãéêíóôõúçÁÀÂÃÉÊÍÓÔÕÚÇ_-]+)/g;
    const parts = text.split(tokenRegex);
    return parts.map((part, idx) => {
      if (part.startsWith('[[') && part.endsWith(']]')) {
        const inner = part.slice(2, -2).split('|')[0].trim();
        return (
          <button
            key={idx}
            type="button"
            onClick={() => void handleOpenOrCreateWikiLink(inner)}
            className="inline-flex items-center gap-0.5 text-blue-600 dark:text-blue-400 hover:underline font-medium cursor-pointer"
          >
            {inner}
          </button>
        );
      }
      if (part.startsWith('**') && part.endsWith('**')) {
        return (
          <strong key={idx} className="font-semibold text-slate-900 dark:text-white">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        return (
          <code
            key={idx}
            className="px-1 py-0.5 rounded bg-slate-200 dark:bg-[#2a2a32] text-emerald-700 dark:text-emerald-300 font-mono text-[12.5px]"
          >
            {part.slice(1, -1)}
          </code>
        );
      }
      if (part.startsWith('#') && part.length > 1) {
        const cleanTag = part.slice(1).toLowerCase();
        return (
          <button
            key={idx}
            type="button"
            onClick={() => {
              setActiveTag((prev) => (prev === cleanTag ? '' : cleanTag));
              setMobilePane('list');
            }}
            className="text-sky-600 dark:text-sky-400 hover:underline font-medium cursor-pointer"
          >
            {part}
          </button>
        );
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  };

  return (
    <div className="flex flex-col h-full w-full bg-white dark:bg-[#141417] text-slate-900 dark:text-[#ececec] overflow-hidden">
      {/* Mobile Sub-Navigation */}
      <div className="lg:hidden flex items-center gap-1 p-2 border-b border-slate-200 dark:border-[#27272e] bg-slate-50 dark:bg-[#19191d] shrink-0">
        <button
          type="button"
          onClick={() => setMobilePane('list')}
          className={`flex-1 min-h-[40px] px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
            mobilePane === 'list'
              ? 'bg-white dark:bg-[#2a2a32] text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-neutral-400'
          }`}
        >
          Notas ({notes.length})
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('editor')}
          className={`flex-1 min-h-[40px] px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
            mobilePane === 'editor'
              ? 'bg-white dark:bg-[#2a2a32] text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-neutral-400'
          }`}
        >
          Editor
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('context')}
          className={`flex-1 min-h-[40px] px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
            mobilePane === 'context'
              ? 'bg-white dark:bg-[#2a2a32] text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-neutral-400'
          }`}
        >
          Grafo & Tarefas
        </button>
      </div>

      {/* Main 3-Pane Obsidian Grid */}
      <div className="flex-1 min-h-0 flex lg:grid lg:grid-cols-[270px_1fr_320px] overflow-hidden">
        {/* LEFT PANE: Folders, Tags, Search & Notes */}
        <aside
          className={`${
            mobilePane === 'list' ? 'flex w-full' : 'hidden lg:flex'
          } flex-col border-r border-slate-200 dark:border-[#26262d] bg-slate-50 dark:bg-[#18181c] min-h-0 overflow-hidden`}
        >
          <div className="p-3 border-b border-slate-200 dark:border-[#26262d] space-y-2.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <BookOpen className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <span className="text-sm font-bold tracking-tight truncate">Cofre de Notas</span>
              </div>
              <button
                type="button"
                onClick={() => void handleCreateNewNote()}
                className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>Nova Nota</span>
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Pesquisar notas ou #tags..."
                className="w-full min-h-[36px] pl-8 pr-2.5 py-1.5 rounded-lg bg-white dark:bg-[#111114] border border-slate-200 dark:border-[#2d2d35] text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-200/70 dark:bg-[#111114] overflow-x-auto">
              {FOLDERS.map((folder) => (
                <button
                  key={folder}
                  type="button"
                  onClick={() => setActiveFolder(folder)}
                  className={`flex-1 min-h-[30px] px-2 py-1 rounded-md text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    activeFolder === folder
                      ? 'bg-white dark:bg-[#27272e] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {folder}
                </button>
              ))}
            </div>

            {allTags.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                {allTags.map(([tag, count]) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setActiveTag((prev) => (prev === tag ? '' : tag))}
                    className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                      activeTag === tag
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-200/80 dark:bg-[#23232a] text-slate-600 dark:text-neutral-300 hover:bg-slate-300/70 dark:hover:bg-[#2d2d36]'
                    }`}
                  >
                    <Hash className="w-2.5 h-2.5" />
                    <span>{tag}</span>
                    <span className="opacity-70 tabular-nums">({count})</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {filteredNotes.length === 0 ? (
              <div className="py-10 px-4 text-center space-y-2.5">
                <p className="text-xs text-slate-500 dark:text-neutral-400">
                  Nenhuma nota corresponde ao filtro atual.
                </p>
                <button
                  type="button"
                  onClick={() => void handleCreateNewNote()}
                  className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-[#26262e] text-xs font-semibold text-slate-800 dark:text-white cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Criar Nota</span>
                </button>
              </div>
            ) : (
              filteredNotes.map((note) => {
                const isSelected = note.id === activeNote?.id;
                return (
                  <button
                    key={note.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(note.id);
                      setMobilePane('editor');
                    }}
                    className={`w-full text-left px-3 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-white dark:bg-[#23232a] border-blue-500/50 shadow-xs'
                        : 'bg-transparent border-transparent hover:bg-slate-200/50 dark:hover:bg-[#1f1f25]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[13px] font-semibold text-slate-900 dark:text-white truncate">
                        {note.title}
                      </span>
                      {note.pinned && (
                        <Pin className="w-3 h-3 text-amber-500 shrink-0" />
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-neutral-400 mt-1 tabular-nums truncate">
                      <span>{note.folder || 'Notas'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{new Date(note.updatedAtMs).toLocaleDateString('pt-PT')}</span>
                      {note.links.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{note.links.length} ligações</span>
                        </>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* CENTER PANE: Markdown Editor & Rich Wikilink Preview */}
        <main
          className={`${
            mobilePane === 'editor' ? 'flex w-full' : 'hidden lg:flex'
          } flex-col min-h-0 overflow-hidden bg-white dark:bg-[#141417]`}
        >
          {!activeNote ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
              <BookOpen className="w-9 h-9 text-slate-400 dark:text-neutral-500" />
              <div className="space-y-1 max-w-sm">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Notas e Tarefas Persistentes
                </h2>
                <p className="text-xs text-slate-500 dark:text-neutral-400">
                  Cria notas em Markdown com ligações <code className="font-mono">[[wikilinks]]</code>, etiquetas e tarefas sincronizadas com o agente.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleCreateNewNote()}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
              >
                <FilePlus2 className="w-4 h-4" />
                <span>Criar Primeira Nota</span>
              </button>
            </div>
          ) : (
            <>
              {/* Editor Top Controls */}
              <div className="px-4 py-2.5 border-b border-slate-200 dark:border-[#26262d] flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 dark:bg-[#17171b] shrink-0">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <input
                    type="text"
                    value={draftTitle}
                    onChange={(e) => {
                      setDraftTitle(e.target.value);
                      setIsDirty(true);
                    }}
                    className="min-w-[140px] flex-1 bg-transparent text-sm sm:text-base font-bold text-slate-900 dark:text-white focus:outline-none truncate"
                    placeholder="Título da nota..."
                  />
                  <div className="hidden sm:flex items-center gap-1 text-xs text-slate-500 dark:text-neutral-400">
                    <Folder className="w-3.5 h-3.5" />
                    <select
                      value={draftFolder}
                      onChange={(e) => {
                        setDraftFolder(e.target.value);
                        setIsDirty(true);
                      }}
                      className="bg-transparent text-xs font-medium text-slate-700 dark:text-neutral-300 focus:outline-none cursor-pointer"
                    >
                      <option value="Notas" className="bg-white dark:bg-[#1b1b20]">Notas</option>
                      <option value="Projetos" className="bg-white dark:bg-[#1b1b20]">Projetos</option>
                      <option value="Relatórios" className="bg-white dark:bg-[#1b1b20]">Relatórios</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <div className="flex items-center p-0.5 rounded-lg bg-slate-200/70 dark:bg-[#222229]">
                    <button
                      type="button"
                      onClick={() => setEditorMode('edit')}
                      className={`min-h-[32px] inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium cursor-pointer ${
                        editorMode === 'edit'
                          ? 'bg-white dark:bg-[#30303a] text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-neutral-400'
                      }`}
                      title="Apenas Editor"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Editar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditorMode('split')}
                      className={`hidden md:inline-flex min-h-[32px] items-center gap-1 px-2 py-1 rounded-md text-xs font-medium cursor-pointer ${
                        editorMode === 'split'
                          ? 'bg-white dark:bg-[#30303a] text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-neutral-400'
                      }`}
                      title="Editor e Pré-visualização"
                    >
                      <SplitSquareHorizontal className="w-3.5 h-3.5" />
                      <span>Dividir</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditorMode('read')}
                      className={`min-h-[32px] inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium cursor-pointer ${
                        editorMode === 'read'
                          ? 'bg-white dark:bg-[#30303a] text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-neutral-400'
                      }`}
                      title="Modo Leitura"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Ler</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setDraftPinned((v) => !v);
                      setIsDirty(true);
                    }}
                    className={`min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border cursor-pointer ${
                      draftPinned
                        ? 'bg-amber-500/15 border-amber-500/40 text-amber-600 dark:text-amber-300'
                        : 'border-slate-200 dark:border-[#2d2d35] text-slate-500 dark:text-neutral-400'
                    }`}
                    title="Fixar nota"
                    aria-label="Fixar nota"
                  >
                    <Pin className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleSaveCurrent()}
                    disabled={isSaving}
                    className={`min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                      isDirty
                        ? 'bg-blue-600 hover:bg-blue-500 text-white'
                        : 'bg-slate-200 dark:bg-[#26262e] text-slate-700 dark:text-neutral-200'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{isSaving ? 'A guardar...' : isDirty ? 'Guardar' : 'Guardado'}</span>
                  </button>

                  {confirmDeleteNoteId === activeNote.id ? (
                    <button
                      type="button"
                      onClick={() => {
                        void onDeleteNote(activeNote.id);
                        setConfirmDeleteNoteId(null);
                      }}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Confirmar
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteNoteId(activeNote.id)}
                      className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-[#2d2d35] text-slate-500 dark:text-neutral-400 hover:text-rose-500 cursor-pointer"
                      title="Eliminar nota"
                      aria-label="Eliminar nota"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Editor + Preview Split Area */}
              <div
                className={`flex-1 min-h-0 grid ${
                  editorMode === 'split' ? 'md:grid-cols-2' : 'grid-cols-1'
                } overflow-hidden`}
              >
                {(editorMode === 'edit' || editorMode === 'split') && (
                  <div className="relative flex flex-col min-h-0 border-r border-slate-200 dark:border-[#26262d]">
                    <textarea
                      ref={textareaRef}
                      value={draftContent}
                      onChange={(e) => handleContentChange(e.target.value)}
                      onBlur={() => {
                        if (isDirty) void handleSaveCurrent();
                      }}
                      spellCheck={false}
                      placeholder="Escreve em Markdown... Usa [[Nome da Nota]] para ligar notas e #etiqueta para organizar."
                      className="flex-1 w-full resize-none p-4 bg-transparent text-[13.5px] leading-relaxed font-mono text-slate-800 dark:text-neutral-200 focus:outline-none"
                    />

                    {/* [[Wikilink]] Autocomplete Popover */}
                    {wikiSuggestQuery !== null && wikiSuggestions.length > 0 && (
                      <div className="absolute left-4 bottom-4 z-20 w-72 rounded-xl bg-white dark:bg-[#1f1f25] border border-slate-200 dark:border-[#34343f] shadow-xl p-1.5 space-y-0.5">
                        <div className="px-2 py-1 text-[11px] font-medium text-slate-500 dark:text-neutral-400">
                          Ligar a nota existente
                        </div>
                        {wikiSuggestions.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              handleInsertWikiSuggestion(s.title);
                            }}
                            className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-800 dark:text-neutral-200 hover:bg-blue-50 dark:hover:bg-blue-600/20 flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <span className="truncate">{s.title}</span>
                            <span className="text-[10.5px] text-slate-400 dark:text-neutral-500 shrink-0">
                              {s.folder}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {(editorMode === 'read' || editorMode === 'split') && (
                  <div
                    className={`${
                      editorMode === 'split' ? 'hidden md:block' : 'block'
                    } overflow-y-auto p-5 space-y-2.5 text-[14px] leading-relaxed`}
                  >
                    {draftContent.split('\n').map((line, idx) => {
                      if (!line.trim()) return <div key={idx} className="h-2" />;
                      if (line.startsWith('# ')) {
                        return (
                          <h1 key={idx} className="text-xl font-bold text-slate-900 dark:text-white pt-1">
                            {renderInlineMarkdown(line.slice(2))}
                          </h1>
                        );
                      }
                      if (line.startsWith('## ')) {
                        return (
                          <h2 key={idx} className="text-base font-bold text-slate-900 dark:text-white pt-2">
                            {renderInlineMarkdown(line.slice(3))}
                          </h2>
                        );
                      }
                      if (line.startsWith('### ')) {
                        return (
                          <h3 key={idx} className="text-sm font-semibold text-slate-800 dark:text-neutral-100 pt-1">
                            {renderInlineMarkdown(line.slice(4))}
                          </h3>
                        );
                      }
                      const cbMatch = line.match(/^\s*-\s+\[([ xX])\]\s+(.*)$/);
                      if (cbMatch) {
                        const checked = cbMatch[1].toLowerCase() === 'x';
                        return (
                          <div
                            key={idx}
                            className="w-full flex items-start gap-2 text-left py-0.5 hover:bg-slate-100/70 dark:hover:bg-[#1e1e24] rounded px-1 -mx-1"
                          >
                            <button
                              type="button"
                              onClick={() => void handleToggleMarkdownCheckbox(idx)}
                              className="shrink-0 mt-0.5 cursor-pointer"
                              aria-label={checked ? 'Desmarcar tarefa' : 'Concluir tarefa'}
                            >
                              {checked ? (
                                <CheckSquare className="w-4 h-4 text-emerald-500" />
                              ) : (
                                <Square className="w-4 h-4 text-slate-400 dark:text-neutral-500" />
                              )}
                            </button>
                            <span
                              className={
                                checked
                                  ? 'line-through text-slate-400 dark:text-neutral-500'
                                  : 'text-slate-800 dark:text-neutral-200'
                              }
                            >
                              {renderInlineMarkdown(cbMatch[2])}
                            </span>
                          </div>
                        );
                      }
                      if (line.startsWith('- ')) {
                        return (
                          <div key={idx} className="flex items-start gap-2 pl-1">
                            <span className="text-slate-400 dark:text-neutral-500 mt-1">•</span>
                            <span className="text-slate-700 dark:text-neutral-300">
                              {renderInlineMarkdown(line.slice(2))}
                            </span>
                          </div>
                        );
                      }
                      return (
                        <p key={idx} className="text-slate-700 dark:text-neutral-300">
                          {renderInlineMarkdown(line)}
                        </p>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </main>

        {/* RIGHT PANE: Interactive Graph + Backlinks + Linked Tasks */}
        <aside
          className={`${
            mobilePane === 'context' ? 'flex w-full' : 'hidden lg:flex'
          } flex-col border-l border-slate-200 dark:border-[#26262d] bg-slate-50 dark:bg-[#18181c] min-h-0 overflow-hidden`}
        >
          <div className="p-2.5 border-b border-slate-200 dark:border-[#26262d] shrink-0">
            <div className="flex items-center gap-1 p-0.5 rounded-xl bg-slate-200/70 dark:bg-[#111114]">
              <button
                type="button"
                onClick={() => setRightTab('graph')}
                className={`flex-1 min-h-[34px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  rightTab === 'graph'
                    ? 'bg-white dark:bg-[#27272e] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-neutral-400'
                }`}
              >
                <Network className="w-3.5 h-3.5" />
                <span>Grafo & Links</span>
              </button>
              <button
                type="button"
                onClick={() => setRightTab('tasks')}
                className={`flex-1 min-h-[34px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  rightTab === 'tasks'
                    ? 'bg-white dark:bg-[#27272e] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-neutral-400'
                }`}
              >
                <CheckSquare className="w-3.5 h-3.5" />
                <span className="tabular-nums">
                  Tarefas ({tasks.filter((t) => !t.completed).length})
                </span>
              </button>
            </div>
          </div>

          {rightTab === 'graph' ? (
            <div className="flex-1 overflow-y-auto p-3 space-y-4">
              {/* Interactive SVG Node Graph */}
              <div className="rounded-xl border border-slate-200 dark:border-[#2a2a32] bg-white dark:bg-[#111115] p-2.5">
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-neutral-400 mb-1.5 px-1">
                  <span className="font-semibold text-slate-700 dark:text-neutral-200">
                    Grafo de Conhecimento
                  </span>
                  <span className="tabular-nums">{notes.length} nós</span>
                </div>
                <svg
                  viewBox={`0 0 ${graphLayout.width} ${graphLayout.height}`}
                  className="w-full h-[210px] select-none"
                >
                  {graphLayout.edges.map((edge) => {
                    const p1 = graphLayout.positions.get(edge.from);
                    const p2 = graphLayout.positions.get(edge.to);
                    if (!p1 || !p2) return null;
                    const touchesActive =
                      edge.from === activeNote?.id || edge.to === activeNote?.id;
                    return (
                      <line
                        key={edge.key}
                        x1={p1.x}
                        y1={p1.y}
                        x2={p2.x}
                        y2={p2.y}
                        stroke={touchesActive ? '#3b82f6' : 'currentColor'}
                        strokeOpacity={touchesActive ? 0.85 : 0.2}
                        strokeWidth={touchesActive ? 1.8 : 1}
                      />
                    );
                  })}
                  {Array.from(graphLayout.positions.values()).map(({ x, y, note }) => {
                    const isCurrent = note.id === activeNote?.id;
                    return (
                      <g
                        key={note.id}
                        onClick={() => {
                          setSelectedId(note.id);
                          setMobilePane('editor');
                        }}
                        className="cursor-pointer"
                      >
                        <circle
                          cx={x}
                          cy={y}
                          r={isCurrent ? 9 : 6}
                          fill={isCurrent ? '#2563eb' : '#64748b'}
                          stroke={isCurrent ? '#93c5fd' : 'none'}
                          strokeWidth={isCurrent ? 2.5 : 0}
                        />
                        <text
                          x={x}
                          y={y + (isCurrent ? 20 : 16)}
                          textAnchor="middle"
                          fontSize="9.5"
                          fill="currentColor"
                          opacity={isCurrent ? 0.98 : 0.72}
                        >
                          {note.title.slice(0, 18)}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              {/* Backlinks & Outgoing Links */}
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-neutral-200">
                  <Link2 className="w-3.5 h-3.5 text-blue-500" />
                  <span>Backlinks ({backlinks.length})</span>
                </div>
                {backlinks.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-neutral-400">
                    Nenhuma outra nota referencia <span className="font-mono">[[{activeNote?.title || '...'}]]</span> ainda.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {backlinks.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          setSelectedId(b.id);
                          setMobilePane('editor');
                        }}
                        className="w-full text-left px-3 py-2 rounded-lg border border-slate-200 dark:border-[#2a2a32] bg-white dark:bg-[#1f1f26] hover:border-blue-500/50 text-xs cursor-pointer"
                      >
                        <div className="font-semibold text-slate-900 dark:text-white truncate">
                          {b.title}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-neutral-400 truncate mt-0.5">
                          {b.folder}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {activeNote && activeNote.links.length > 0 && (
                <div className="space-y-2 pt-1">
                  <div className="text-xs font-semibold text-slate-700 dark:text-neutral-200">
                    Ligações desta nota ({activeNote.links.length})
                  </div>
                  <div className="space-y-1">
                    {activeNote.links.map((link) => (
                      <button
                        key={link}
                        type="button"
                        onClick={() => void handleOpenOrCreateWikiLink(link)}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-600/15 truncate cursor-pointer"
                      >
                        [[{link}]]
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
              <form
                onSubmit={(e) => void handleAddTask(e)}
                className="p-3 border-b border-slate-200 dark:border-[#26262d] space-y-2 shrink-0"
              >
                <input
                  type="text"
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder="Nova tarefa persistente..."
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-white dark:bg-[#111114] border border-slate-200 dark:border-[#2d2d35] text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-blue-500"
                />
                <div className="flex items-center gap-2">
                  <select
                    value={newTaskPriority}
                    onChange={(e) => setNewTaskPriority(e.target.value as VaultTaskPriority)}
                    className="min-h-[34px] px-2 rounded-lg bg-white dark:bg-[#111114] border border-slate-200 dark:border-[#2d2d35] text-xs text-slate-700 dark:text-neutral-200"
                  >
                    <option value="high">Prioridade Alta</option>
                    <option value="medium">Prioridade Média</option>
                    <option value="low">Prioridade Baixa</option>
                  </select>
                  <button
                    type="submit"
                    className="flex-1 min-h-[34px] inline-flex items-center justify-center gap-1 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Adicionar</span>
                  </button>
                </div>

                <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-200/70 dark:bg-[#111114]">
                  {(['all', 'pending', 'completed'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setTaskFilter(f)}
                      className={`flex-1 min-h-[28px] rounded-md text-[11px] font-medium cursor-pointer ${
                        taskFilter === f
                          ? 'bg-white dark:bg-[#27272e] text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-neutral-400'
                      }`}
                    >
                      {f === 'all' ? 'Todas' : f === 'pending' ? 'Pendentes' : 'Feitas'}
                    </button>
                  ))}
                </div>
              </form>

              <div className="flex-1 overflow-y-auto p-3 space-y-2">
                {filteredTasks.length === 0 ? (
                  <p className="text-xs text-center text-slate-500 dark:text-neutral-400 py-8">
                    Nenhuma tarefa nesta vista.
                  </p>
                ) : (
                  filteredTasks.map((task) => (
                    <div
                      key={task.id}
                      className="p-2.5 rounded-xl border border-slate-200 dark:border-[#2a2a32] bg-white dark:bg-[#1f1f26] space-y-2"
                    >
                      <div className="flex items-start gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            void onSaveTask({
                              id: task.id,
                              title: task.title,
                              completed: !task.completed,
                              priority: task.priority,
                              noteId: task.noteId,
                              tags: task.tags,
                            })
                          }
                          className="mt-0.5 cursor-pointer shrink-0"
                          aria-label={task.completed ? 'Reabrir tarefa' : 'Concluir tarefa'}
                        >
                          {task.completed ? (
                            <CheckSquare className="w-4 h-4 text-emerald-500" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-400 dark:text-neutral-500" />
                          )}
                        </button>
                        <div className="min-w-0 flex-1">
                          <div
                            className={`text-xs font-medium leading-snug ${
                              task.completed
                                ? 'line-through text-slate-400 dark:text-neutral-500'
                                : 'text-slate-900 dark:text-white'
                            }`}
                          >
                            {task.title}
                          </div>
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5 tabular-nums">
                            <span
                              className={
                                task.priority === 'high'
                                  ? 'text-rose-500 font-medium'
                                  : task.priority === 'low'
                                    ? 'text-slate-400'
                                    : 'text-amber-500'
                              }
                            >
                              {task.priority === 'high'
                                ? 'Alta'
                                : task.priority === 'low'
                                  ? 'Baixa'
                                  : 'Média'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{new Date(task.updatedAtMs).toLocaleDateString('pt-PT')}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void onDeleteTask(task.id)}
                          className="text-slate-400 hover:text-rose-500 p-1 cursor-pointer shrink-0"
                          aria-label="Eliminar tarefa"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {!task.completed && (
                        <button
                          type="button"
                          onClick={() =>
                            onScheduleTaskFromVault(
                              task.title,
                              `Executa a tarefa guardada em Notas e Tarefas: ${task.title}`
                            )
                          }
                          className="w-full min-h-[30px] inline-flex items-center justify-center gap-1.5 px-2 py-1 rounded-lg bg-slate-100 dark:bg-[#2a2a33] hover:bg-blue-50 dark:hover:bg-blue-600/20 text-[11px] font-medium text-slate-700 dark:text-neutral-200 cursor-pointer"
                        >
                          <CalendarClock className="w-3 h-3 text-blue-500" />
                          <span>Agendar no Servidor</span>
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
