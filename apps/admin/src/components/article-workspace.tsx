'use client';
// Espace de travail d'un article : les boutons d'action, puis le formulaire (si la personne
// peut modifier le texte) ou l'aperçu en lecture seule.

// Outils React.
import { useState, type ReactNode } from 'react';
// Type des actions.
import type { EditorialAction } from '@ortm/domain';
// Formes des données.
import type { AdminArticle, Category, Region } from '../lib/types';
// Boutons d'action et formulaire.
import { ArticleActions } from './article-actions';
import { ArticleForm } from './article-form';

// Propriétés.
interface ArticleWorkspaceProps {
  // Article affiché.
  article: AdminArticle;
  // Référentiels du formulaire.
  categories: Category[];
  regions: Region[];
  // Droits calculés par le serveur.
  editable: boolean;
  actions: EditorialAction[];
  canDelete: boolean;
  // Aperçu en lecture seule, rendu par le serveur.
  preview: ReactNode;
}

// Composant.
export function ArticleWorkspace(props: ArticleWorkspaceProps) {
  // Modifications non enregistrées dans le formulaire.
  const [dirty, setDirty] = useState(false);
  return (
    <div className="mt-6 space-y-6">
      <ArticleActions
        article={props.article}
        actions={props.actions}
        canDelete={props.canDelete}
        blocked={props.editable && dirty}
      />
      {props.editable ? (
        <ArticleForm
          article={props.article}
          categories={props.categories}
          regions={props.regions}
          onDirtyChange={setDirty}
        />
      ) : (
        props.preview
      )}
    </div>
  );
}
