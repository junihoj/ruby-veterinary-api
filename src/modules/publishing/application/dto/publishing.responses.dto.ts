/**
 * Publishing API response shapes (publishing.yaml M7). Ids are prefixed
 * (`art_`, `cat_`, `tag_`, `stf_`), URLs are short-lived presigned links, and
 * timestamps are ISO-8601 strings.
 */

export interface ArticleCategoryRefDto {
  id: string;
  name: string;
  slug: string;
}

export interface ArticleTagRefDto {
  id: string;
  name: string;
  slug: string;
}

export interface ArticleAuthorDto {
  id: string;
  displayName: string;
  title: string;
}

export interface ArticleSeoDto {
  metaTitle: string | null;
  metaDescription: string | null;
  canonicalPath: string | null;
  noIndex: boolean;
}

export interface ArticleSummaryDto {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  coverObjectKey: string | null;
  coverUrl: string | null;
  status: string;
  category: ArticleCategoryRefDto | null;
  tags: ArticleTagRefDto[];
  author: ArticleAuthorDto | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ArticleImageDto {
  id: string;
  role: string;
  url: string | null;
  widthPx: number | null;
  heightPx: number | null;
  altText: string | null;
  caption: string | null;
  decorative: boolean;
  status: string;
  sortOrder: number;
  renditions: Array<{
    kind: string;
    url: string;
    widthPx: number;
    heightPx: number;
  }>;
}

export interface ArticleDetailDto extends ArticleSummaryDto {
  bodyMd: string;
  seo: ArticleSeoDto | null;
  related: ArticleSummaryDto[];
  images: ArticleImageDto[];
}

export interface CategoryDto {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  sortOrder: number;
}

export interface TagDto {
  id: string;
  name: string;
  slug: string;
}

export interface NewsletterSubscriptionDto {
  email: string;
  status: string;
}

export interface ArticleSlugRedirectDto {
  oldSlug: string;
  canonicalSlug: string;
}

export interface ArticleRedirectDto {
  canonicalSlug: string;
}

export type GetArticleResult = ArticleDetailDto | ArticleRedirectDto;

export interface NewsletterAdminSubscriberDto {
  id: string;
  email: string;
  status: string;
  source: string | null;
  consentedAt: string;
  confirmedAt: string | null;
  createdAt: string;
}

export interface NewsletterAdminCountsDto {
  pending: number;
  confirmed: number;
  unsubscribed: number;
  total: number;
}

export interface NewsletterActionDto {
  status: string;
}
