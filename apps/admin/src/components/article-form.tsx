'use client';
// Formulaire de création et de modification d'un article (React Hook Form et schéma Zod de
// @ortm/domain, le même que celui de l'API).
// - Création : POST avec une clé d'idempotence, pour qu'un double envoi ne crée qu'un article.
// - Modification : PATCH avec la version lue. Si quelqu'un a enregistré entre-temps, l'API
//   répond 409 et on propose de recharger.
// - Tant qu'il reste des modifications non enregistrées, on prévient avant de quitter la page.

// Résolveur Zod pour React Hook Form.
import { zodResolver } from '@hookform/resolvers/zod';
// Schéma d'un article, partagé avec l'API.
import { createArticleSchema } from '@ortm/domain';
// Navigation de Next.js.
import { useRouter } from 'next/navigation';
// Outils React.
import { useEffect, useRef, useState } from 'react';
// Gestion du formulaire.
import { Controller, useForm } from 'react-hook-form';
// Types déduits du schéma.
import type { z } from 'zod';
// Messages de Zod en français.
import '../lib/client/zod-fr';
// Erreurs du BFF.
import { BffError, errorMessage } from '../lib/client/bff';
// Appel du BFF avec le jeton anti-CSRF.
import { useBff } from '../lib/client/csrf';
// Vrai une fois React branché sur la page.
import { useHydrated } from '../lib/client/use-hydrated';
// Alerte avant de quitter la page.
import { useUnsavedChangesWarning } from '../lib/client/unsaved-changes';
// Formes des données.
import type { AdminArticle, Category, Region } from '../lib/types';
// Fenêtre de conflit.
import { ConflictDialog } from './conflict-dialog';
// Téléversement de l'illustration.
import { HeroUpload } from './hero-upload';
// Styles communs.
import {
  alertClass,
  fieldErrorClass,
  hintClass,
  inputClass,
  labelClass,
  primaryButton,
  successClass,
} from './styles';

// Valeurs saisies et valeurs validées.
type ArticleInput = z.input<typeof createArticleSchema>;
type ArticleOutput = z.output<typeof createArticleSchema>;
// Noms des champs.
type FieldName = keyof ArticleInput;
// Champs qui peuvent recevoir une erreur renvoyée par l'API.
const FIELDS: FieldName[] = [
  'title',
  'excerpt',
  'body',
  'byline',
  'heroId',
  'regionId',
  'categoryIds',
];

// Valeurs de départ du formulaire.
function valuesOf(article?: AdminArticle): ArticleInput {
  // Nouvel article : tout est vide.
  if (!article)
    return {
      title: '',
      excerpt: '',
      body: '',
      byline: '',
      heroId: null,
      regionId: null,
      categoryIds: [],
    };
  // Article existant. L'API renvoie le nom de l'auteur quand aucune signature n'est saisie :
  // dans ce cas, le champ reste vide.
  return {
    title: article.title,
    excerpt: article.excerpt,
    body: article.body,
    byline: article.byline === article.authorName ? '' : article.byline,
    heroId: article.heroId,
    regionId: article.regionId,
    categoryIds: article.categories.map((category) => category.id),
  };
}

// Propriétés.
interface ArticleFormProps {
  // Article à modifier ; absent pour une création.
  article?: AdminArticle;
  // Catégories et régions proposées.
  categories: Category[];
  regions: Region[];
  // Prévient le parent quand il y a des modifications non enregistrées.
  onDirtyChange?: (dirty: boolean) => void;
}

// Formulaire.
export function ArticleForm({ article, categories, regions, onDirtyChange }: ArticleFormProps) {
  // Appel du BFF et navigation.
  const bff = useBff();
  // Boutons inactifs tant que React n'a pas pris la main sur la page.
  const hydrated = useHydrated();
  const router = useRouter();
  // Version sur laquelle on travaille (verrouillage optimiste).
  const [version, setVersion] = useState(article?.version);
  // Dernière version reçue du serveur, pour savoir quand la page a été rechargée.
  const syncedVersion = useRef(article?.version);
  // Aperçu de l'illustration.
  const [hero, setHero] = useState(article?.hero ?? null);
  // Messages.
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [conflict, setConflict] = useState<string | null>(null);
  // Clé d'idempotence de la création, gardée tant que l'envoi n'a pas abouti.
  const idempotencyKey = useRef<string | null>(null);
  // Formulaire validé par le schéma de l'API.
  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    setValue,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<ArticleInput, unknown, ArticleOutput>({
    resolver: zodResolver(createArticleSchema),
    defaultValues: valuesOf(article),
  });

  // Alerte avant de quitter la page avec des modifications non enregistrées.
  useUnsavedChangesWarning(isDirty && !isSubmitting);
  // Le parent désactive les actions éditoriales tant que tout n'est pas enregistré.
  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  // La page a été rechargée avec une autre version (après « Recharger », ou une action
  // éditoriale) : le formulaire reprend les données du serveur.
  useEffect(() => {
    if (!article || article.version === syncedVersion.current) return;
    syncedVersion.current = article.version;
    setVersion(article.version);
    setHero(article.hero);
    reset(valuesOf(article));
  }, [article, reset]);

  // Envoi.
  const onSubmit = async (values: ArticleOutput) => {
    // On efface les anciens messages.
    setProblem(null);
    setSaved(false);
    try {
      // Création : un nouveau brouillon, puis sa page.
      if (!article) {
        idempotencyKey.current ??= crypto.randomUUID();
        const created = await bff<AdminArticle>('/bff/api/admin/articles', {
          method: 'POST',
          json: values,
          idempotencyKey: idempotencyKey.current,
        });
        // Plus rien en attente : l'alerte de sortie ne se déclenche pas.
        reset(values);
        router.push(`/articles/${created.id}`);
        return;
      }
      // Modification, avec la version lue.
      const updated = await bff<AdminArticle>(`/bff/api/admin/articles/${article.id}`, {
        method: 'PATCH',
        json: { ...values, version },
      });
      // Le formulaire repart de la version enregistrée.
      syncedVersion.current = updated.version;
      setVersion(updated.version);
      setHero(updated.hero);
      reset(valuesOf(updated));
      setSaved(true);
      // Les autres parties de la page (statut, version, actions) sont relues.
      router.refresh();
    } catch (error) {
      // Après une vraie réponse du serveur, une nouvelle tentative de création aura une
      // nouvelle clé. Après une coupure réseau, on garde la clé : si le premier envoi était
      // arrivé, l'API renverra le même article au lieu d'en créer un second.
      if (!(error instanceof BffError) || error.status !== 0) idempotencyKey.current = null;
      // Conflit de version ou de statut : on propose de recharger.
      if (error instanceof BffError && error.status === 409) {
        setConflict(error.message);
        return;
      }
      // Erreurs rattachées à un champ.
      if (error instanceof BffError && error.errors.length > 0) {
        for (const item of error.errors) {
          const field = item.field.split('.')[0] as FieldName;
          if (FIELDS.includes(field)) setError(field, { message: item.message });
        }
      }
      // Message général.
      setProblem(errorMessage(error));
    }
  };

  return (
    <form method="post" onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-6">
      {/* Messages généraux. */}
      {problem && (
        <p role="alert" className={alertClass}>
          {problem}
        </p>
      )}
      {saved && (
        <p role="status" className={successClass}>
          Modifications enregistrées.
        </p>
      )}
      {/* Titre. */}
      <div>
        <label htmlFor="title" className={labelClass}>
          Titre
        </label>
        <input
          id="title"
          type="text"
          aria-invalid={errors.title ? true : undefined}
          aria-describedby={errors.title ? 'title-erreur' : undefined}
          className={inputClass}
          {...register('title')}
        />
        {errors.title && (
          <p id="title-erreur" className={fieldErrorClass}>
            {errors.title.message}
          </p>
        )}
      </div>
      {/* Chapeau. */}
      <div>
        <label htmlFor="excerpt" className={labelClass}>
          Chapeau
        </label>
        <p id="excerpt-aide" className={hintClass}>
          Le résumé affiché dans les listes (400 caractères au plus). Obligatoire pour la relecture.
        </p>
        <textarea
          id="excerpt"
          rows={3}
          aria-invalid={errors.excerpt ? true : undefined}
          aria-describedby={errors.excerpt ? 'excerpt-aide excerpt-erreur' : 'excerpt-aide'}
          className={inputClass}
          {...register('excerpt')}
        />
        {errors.excerpt && (
          <p id="excerpt-erreur" className={fieldErrorClass}>
            {errors.excerpt.message}
          </p>
        )}
      </div>
      {/* Texte. */}
      <div>
        <label htmlFor="body" className={labelClass}>
          Texte
        </label>
        <p id="body-aide" className={hintClass}>
          HTML simple : paragraphes &lt;p&gt;, intertitres &lt;h2&gt;, listes et liens. Le reste est
          retiré à l’enregistrement.
        </p>
        <textarea
          id="body"
          rows={14}
          aria-invalid={errors.body ? true : undefined}
          aria-describedby={errors.body ? 'body-aide body-erreur' : 'body-aide'}
          className={`${inputClass} font-mono text-sm`}
          {...register('body')}
        />
        {errors.body && (
          <p id="body-erreur" className={fieldErrorClass}>
            {errors.body.message}
          </p>
        )}
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        {/* Signature. */}
        <div>
          <label htmlFor="byline" className={labelClass}>
            Signature (facultative)
          </label>
          <p id="byline-aide" className={hintClass}>
            Laissez vide pour signer du nom de l’auteur.
          </p>
          <input
            id="byline"
            type="text"
            aria-invalid={errors.byline ? true : undefined}
            aria-describedby={errors.byline ? 'byline-aide byline-erreur' : 'byline-aide'}
            className={inputClass}
            {...register('byline')}
          />
          {errors.byline && (
            <p id="byline-erreur" className={fieldErrorClass}>
              {errors.byline.message}
            </p>
          )}
        </div>
        {/* Région : la valeur vide devient null. */}
        <div>
          <label htmlFor="regionId" className={labelClass}>
            Région (facultative)
          </label>
          <select
            id="regionId"
            aria-invalid={errors.regionId ? true : undefined}
            className={`${inputClass} md:mt-7`}
            {...register('regionId', { setValueAs: (value: string | null) => value || null })}
          >
            <option value="">Aucune région</option>
            {regions.map((region) => (
              <option key={region.id} value={region.id}>
                {region.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      {/* Catégories. */}
      <fieldset aria-describedby={errors.categoryIds ? 'categories-erreur' : undefined}>
        <legend className={labelClass}>Catégories</legend>
        <p className={hintClass}>Cinq au plus. Au moins une est exigée pour la relecture.</p>
        {/* Cases contrôlées à la main : avec register(), une seule case renverrait un texte au
            lieu d'une liste. */}
        <Controller
          control={control}
          name="categoryIds"
          render={({ field }) => {
            // Catégories cochées.
            const checked = field.value ?? [];
            return (
              <div className="mt-2 grid gap-2 sm:grid-cols-2 md:grid-cols-3">
                {categories.map((category) => (
                  <label key={category.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      name={field.name}
                      value={category.id}
                      checked={checked.includes(category.id)}
                      onBlur={field.onBlur}
                      onChange={(event) =>
                        // On ajoute ou on retire la catégorie de la liste.
                        field.onChange(
                          event.target.checked
                            ? [...checked, category.id]
                            : checked.filter((id) => id !== category.id),
                        )
                      }
                    />
                    {category.name}
                  </label>
                ))}
              </div>
            );
          }}
        />

        {errors.categoryIds && (
          <p id="categories-erreur" className={fieldErrorClass}>
            {errors.categoryIds.message}
          </p>
        )}
      </fieldset>
      {/* Illustration : son identifiant fait partie des valeurs envoyées. */}
      <HeroUpload
        hero={hero}
        onUploaded={(media) => {
          setValue('heroId', media.id, { shouldDirty: true });
          setHero(media.url ? { ...media, url: media.url } : null);
        }}
        onRemove={() => {
          setValue('heroId', null, { shouldDirty: true });
          setHero(null);
        }}
      />
      {/* Envoi : désactivé pendant la requête. */}
      <button type="submit" disabled={!hydrated || isSubmitting} className={primaryButton}>
        {isSubmitting
          ? 'Enregistrement…'
          : article
            ? 'Enregistrer les modifications'
            : 'Créer le brouillon'}
      </button>
      {/* Conflit 409. */}
      <ConflictDialog message={conflict} onClose={() => setConflict(null)} />
    </form>
  );
}
