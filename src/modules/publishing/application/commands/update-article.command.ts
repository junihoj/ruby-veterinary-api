import { UpdateArticleDto } from '../dto/publishing.requests.dto';

/** PATCH /articles/{id} - partial content/metadata edit (no status changes). */
export class UpdateArticleCommand {
  constructor(
    public readonly id: string,
    public readonly input: UpdateArticleDto,
  ) {}
}
