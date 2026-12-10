/**
 * A trimmed copy of the export forms in a real component library's declarations (shaped like @carbon/react's): a test fixture.
 */
import './feature-flags';
export * from './components/Button';
export * from './components/DataTable';
export * as preview__Card from './components/Card';
export { FeatureFlags, useFeatureFlag, FeatureFlags as unstable_FeatureFlags, // this export can be removed in v12
useFeatureFlag as unstable_useFeatureFlag, } from './components/FeatureFlags';
export { PageSelector as unstable_PageSelector, Pagination as unstable_Pagination, } from './components/Pagination/experimental';
export type { ThemeTokens } from './types';
export declare const ClassPrefix: (props: { prefix: string }) => unknown;
