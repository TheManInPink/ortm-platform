// Protection de GraphQL contre les requêtes abusives.

// Outils GraphQL.
import {
  GraphQLError,
  Kind,
  NoSchemaIntrospectionCustomRule,
  type ASTVisitor,
  type SelectionSetNode,
  type ValidationContext,
} from 'graphql';
// Type de greffon Yoga.
import type { Plugin } from 'graphql-yoga';

// Profondeur maximale d'imbrication.
export const MAX_DEPTH = 8;
// Nombre maximal de champs demandés, alias compris.
export const MAX_FIELDS = 200;
// Nombre maximal de champs racine (évite de multiplier une requête coûteuse par alias).
export const MAX_ROOT_FIELDS = 10;
// Nombre maximal de jetons lexicaux.
const MAX_TOKENS = 2000;

// Règle de validation limitant profondeur et nombre de champs.
export function limitsRule(context: ValidationContext): ASTVisitor {
  // Visite chaque opération du document.
  return {
    OperationDefinition(operation) {
      // Compteur global de champs.
      let fields = 0;
      // Compteur de champs racine.
      let rootFields = 0;
      // Empêche de signaler plusieurs fois.
      let rejected = false;
      // Signale une limite dépassée.
      const reject = (message: string) => {
        // Une seule erreur suffit.
        if (!rejected)
          context.reportError(
            new GraphQLError(message, {
              nodes: operation,
              extensions: { code: 'REQUETE_TROP_COMPLEXE', http: { status: 400 } },
            }),
          );
        // Arrête le parcours.
        rejected = true;
      };
      // Parcours récursif ; « fragments » évite les cycles.
      const walk = (set: SelectionSetNode, depth: number, fragments: ReadonlySet<string>): void => {
        // Chaque sélection.
        for (const selection of set.selections) {
          // Limite déjà dépassée : arrêt immédiat, même face à une explosion de fragments.
          if (rejected) return;
          // Fragment nommé.
          if (selection.kind === Kind.FRAGMENT_SPREAD) {
            // Nom.
            const name = selection.name.value;
            // Définition.
            const fragment = context.getFragment(name);
            // Parcours sans cycle, au même niveau de profondeur.
            if (fragment && !fragments.has(name))
              walk(fragment.selectionSet, depth, new Set([...fragments, name]));
            // Suivant.
            continue;
          }
          // Fragment en ligne : même niveau.
          if (selection.kind === Kind.INLINE_FRAGMENT) {
            // Parcours.
            walk(selection.selectionSet, depth, fragments);
            // Suivant.
            continue;
          }
          // L'introspection est gérée séparément.
          if (selection.name.value.startsWith('__')) continue;
          // Compte le champ.
          fields += 1;
          // Compte le champ racine.
          if (depth === 1) rootFields += 1;
          // On contrôle le nombre de champs.
          if (fields > MAX_FIELDS) return reject(`Au plus ${MAX_FIELDS} champs par requête`);
          // On contrôle les champs racine.
          if (rootFields > MAX_ROOT_FIELDS)
            return reject(`Au plus ${MAX_ROOT_FIELDS} champs racine par requête`);
          // On contrôle la profondeur.
          if (depth > MAX_DEPTH) return reject(`Profondeur maximale : ${MAX_DEPTH}`);
          // Niveau suivant.
          if (selection.selectionSet) walk(selection.selectionSet, depth + 1, fragments);
        }
      };
      // Départ à la racine.
      walk(operation.selectionSet, 1, new Set());
    },
  };
}

// Greffon Yoga appliquant les protections.
export function protectionPlugin(allowIntrospection: boolean): Plugin {
  // Points d'accroche.
  return {
    // Analyse : borne le nombre de jetons.
    onParse({ parseFn, setParseFn }) {
      // Remplace la fonction d'analyse.
      setParseFn((source, options) => parseFn(source, { ...options, maxTokens: MAX_TOKENS }));
    },
    // Validation : ajoute les règles.
    onValidate({ addValidationRule }) {
      // Profondeur et nombre de champs.
      addValidationRule(limitsRule);
      // Introspection interdite en production.
      if (!allowIntrospection) addValidationRule(NoSchemaIntrospectionCustomRule);
    },
  };
}
