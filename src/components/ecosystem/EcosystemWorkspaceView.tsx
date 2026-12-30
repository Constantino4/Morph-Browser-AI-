import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  FileSpreadsheet,
  FolderPlus,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { USER_GOALS } from '../../data/ecosystemCatalog';
import type { VaultNoteItem, VaultTaskItem } from '../../types/agent';
import type {
  EcosystemProjectItem,
  EcosystemReportItem,
  UserGoalId,
} from '../../types/ecosystem';
import { formatRelativeDatePt } from '../../utils/ecosystemHelpers';

interface EcosystemWorkspaceViewProps {
  projects: EcosystemProjectItem[];
  notes: VaultNoteItem[];
  tasks: VaultTaskItem[];
  reports: EcosystemReportItem[];
  onCreateProject: (input: {
    title: string;
    description: string;
    goal?: UserGoalId;
    tags: string[];
  }) => void;
  onUpdateProjectStatus: (projectId: string, status: EcosystemProjectItem['status']) => void;
  onDeleteProject: (projectId: string) => void;
  onOpenVaultNote: (noteId?: string) => void;
  onOpenReport: (reportId: string) => void;
}

export const EcosystemWorkspaceView: React.FC<EcosystemWorkspaceViewProps> = ({
  projects,
  notes,
  tasks,
  reports,
  onCreateProject,
  onUpdateProjectStatus,
  onDeleteProject,
  onOpenVaultNote,
  onOpenReport,
}) => {
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [goal, setGoal] = useState<string>('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [projects, search]);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 2) {
      setFormError('Indique um nome para o projeto.');
      return;
    }
    const tags = tagsRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 8);
    onCreateProject({
      title: title.trim(),
      description: description.trim(),
      goal: (goal || undefined) as UserGoalId | undefined,
      tags,
    });
    setTitle('');
    setDescription('');
    setGoal('');
    setTagsRaw('');
    setFormError(null);
    setShowCreate(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between pb-5 border-b border-slate-200 dark:border-[#2a2a2a]">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">
            Workspace
          </h1>
          <p className="text-[14px] text-slate-600 dark:text-neutral-400">
            Espaço privado unificado com as suas Notas, Tarefas, pesquisas e relatórios organizados por projeto.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="min-h-[40px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[13.5px] font-semibold hover:opacity-90 cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Novo projeto
        </button>
      </div>

      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="p-5 rounded-xl border border-slate-200 dark:border-[#2f2f2f] bg-white dark:bg-[#1a1a1a] space-y-3.5"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="space-y-1">
              <label htmlFor="ws-title" className="text-[13px] font-semibold text-slate-800 dark:text-neutral-200">
                Nome do projeto *
              </label>
              <input
                id="ws-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex.: Lançamento Loja Online 2026"
                className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 text-[13.5px] text-slate-900 dark:text-white"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="ws-goal" className="text-[13px] font-semibold text-slate-800 dark:text-neutral-200">
                Objetivo associado
              </label>
              <select
                id="ws-goal"
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 text-[13.5px] text-slate-900 dark:text-white"
              >
                <option value="">Opcional...</option>
                {USER_GOALS.map((g) => (
                  <option key={g.id} value={g.id}>{g.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="ws-desc" className="text-[13px] font-semibold text-slate-800 dark:text-neutral-200">
              Descrição
            </label>
            <textarea
              id="ws-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Resumo do objetivo, mercado ou entregas deste projeto."
              className="w-full rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 py-2 text-[13.5px] text-slate-900 dark:text-white"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="ws-tags" className="text-[13px] font-semibold text-slate-800 dark:text-neutral-200">
              Etiquetas (separadas por vírgula)
            </label>
            <input
              id="ws-tags"
              type="text"
              value={tagsRaw}
              onChange={(e) => setTagsRaw(e.target.value)}
              placeholder="Ex.: fornecedores, ecommerce, Q1"
              className="w-full min-h-[38px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 text-[13.5px] text-slate-900 dark:text-white"
            />
          </div>

          {formError && <p className="text-[13px] text-rose-600 dark:text-rose-400">{formError}</p>}

          <div className="flex items-center gap-2 justify-end pt-1">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="min-h-[38px] px-3.5 rounded-lg border border-slate-200 dark:border-[#343434] text-[13px] font-medium text-slate-700 dark:text-neutral-300 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="min-h-[38px] px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[13px] font-semibold cursor-pointer"
            >
              Criar projeto
            </button>
          </div>
        </form>
      )}

      {/* Search Projects */}
      <div className="relative w-full max-w-sm">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Pesquisar projetos..."
          aria-label="Pesquisar projetos"
          className="w-full min-h-[38px] pl-9 pr-3 rounded-lg border border-slate-200 dark:border-[#343434] bg-white dark:bg-[#1a1a1a] text-[13.5px] text-slate-900 dark:text-white"
        />
      </div>

      {/* Projects List */}
      {filteredProjects.length === 0 ? (
        <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-[#343434] text-center space-y-2.5">
          <FolderPlus className="w-6 h-6 text-slate-400 mx-auto" />
          <p className="text-[14px] text-slate-600 dark:text-neutral-400">
            Crie o seu primeiro projeto para agrupar pesquisas, notas, relatórios e tarefas.
          </p>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="min-h-[38px] px-4 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[13px] font-semibold cursor-pointer"
          >
            Criar primeiro projeto
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredProjects.map((proj) => {
            const projReports = reports.filter((r) => r.projectId === proj.id || proj.savedReportIds.includes(r.id));
            return (
              <div
                key={proj.id}
                className="p-5 rounded-xl border border-slate-200 dark:border-[#2f2f2f] bg-white dark:bg-[#1a1a1a] flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-[16px] font-semibold text-slate-900 dark:text-white truncate">
                        {proj.title}
                      </h2>
                      <div className="text-[12px] text-slate-500 dark:text-neutral-400 tabular-nums mt-0.5">
                        {proj.savedResearchCount} pesquisas · {projReports.length} relatórios · Atualizado {formatRelativeDatePt(proj.updatedAtMs)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <select
                        aria-label={`Estado do projeto ${proj.title}`}
                        value={proj.status}
                        onChange={(e) => onUpdateProjectStatus(proj.id, e.target.value as EcosystemProjectItem['status'])}
                        className="min-h-[32px] rounded-md border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-2 text-[12px] text-slate-700 dark:text-neutral-300"
                      >
                        <option value="active">Ativo</option>
                        <option value="paused">Pausa</option>
                        <option value="completed">Concluído</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => onDeleteProject(proj.id)}
                        aria-label={`Apagar projeto ${proj.title}`}
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-500 hover:bg-slate-100 dark:hover:bg-[#2a2a2a] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  {proj.description && (
                    <p className="text-[13.5px] text-slate-600 dark:text-neutral-400 line-clamp-2">
                      {proj.description}
                    </p>
                  )}
                  {proj.tags.length > 0 && (
                    <div className="text-[12px] text-slate-500 dark:text-neutral-400">
                      {proj.tags.join(' · ')}
                    </div>
                  )}
                </div>

                {projReports.length > 0 && (
                  <div className="pt-3 border-t border-slate-100 dark:border-[#262626] space-y-1.5">
                    <div className="text-[12px] font-medium text-slate-500 dark:text-neutral-400">
                      Relatórios ligados
                    </div>
                    {projReports.slice(0, 2).map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => onOpenReport(r.id)}
                        className="w-full text-left text-[13px] font-medium text-blue-600 dark:text-blue-400 hover:underline truncate cursor-pointer flex items-center gap-1.5"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{r.title}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Unified Notes & Reports Links */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-2">
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-semibold text-slate-900 dark:text-white">
              Notas sincronizadas ({notes.length})
            </h2>
            <button
              type="button"
              onClick={() => onOpenVaultNote()}
              className="text-[13px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Abrir Notas
            </button>
          </div>
          <div className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] divide-y divide-slate-100 dark:divide-[#262626]">
            {notes.length === 0 ? (
              <div className="p-4 text-[13.5px] text-slate-500 dark:text-neutral-400">
                As notas guardadas no separador Notas e resultados dos agentes aparecem aqui.
              </div>
            ) : (
              notes.slice(0, 6).map((note) => (
                <button
                  key={note.id}
                  type="button"
                  onClick={() => onOpenVaultNote(note.id)}
                  className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-[#222222] cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <BookOpen className="w-4 h-4 text-slate-400 shrink-0" />
                    <span className="text-[13.5px] font-medium text-slate-900 dark:text-white truncate">
                      {note.title}
                    </span>
                  </div>
                  <span className="text-[12px] text-slate-500 dark:text-neutral-400 tabular-nums shrink-0">
                    {note.folder} · {formatRelativeDatePt(note.updatedAtMs)}
                  </span>
                </button>
              ))
            )}
          </div>
        </section>

        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-semibold text-slate-900 dark:text-white">
              Resumo de tarefas do Workspace ({tasks.length})
            </h2>
          </div>
          <div className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] divide-y divide-slate-100 dark:divide-[#262626]">
            {tasks.length === 0 ? (
              <div className="p-4 text-[13.5px] text-slate-500 dark:text-neutral-400">
                Nenhuma tarefa registada ainda.
              </div>
            ) : (
              tasks.slice(0, 6).map((task) => (
                <div key={task.id} className="px-4 py-3 flex items-center justify-between gap-3">
                  <span
                    className={`text-[13.5px] truncate ${
                      task.completed
                        ? 'line-through text-slate-400 dark:text-neutral-500'
                        : 'text-slate-900 dark:text-white font-medium'
                    }`}
                  >
                    {task.title}
                  </span>
                  <span className="text-[12px] text-slate-500 dark:text-neutral-400 shrink-0">
                    {task.completed ? 'Concluída' : task.priority === 'high' ? 'Prioritária' : 'Pendente'}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
