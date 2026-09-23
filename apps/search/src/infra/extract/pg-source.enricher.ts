import { InjectDataSource } from '@nestjs/typeorm';
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { SearchEnricher } from '../../core/application/ports/search-enricher';
import {
  SearchDocument,
  SEARCH_RESOURCE_TYPES,
} from '../../core/domain/search-document.entity';
import type { SearchIndexedEvent } from '../../core/domain/search-indexed-event';
import { SearchIndexError } from '../../core/errors/search-index.error';
import { ReadInvoiceEntity } from '../read-models/read-invoice.entity';
import { ReadProjectEntity } from '../read-models/read-project.entity';
import { ReadUserEntity } from '../read-models/read-user.entity';

function requiredResourceId(
  payload: Record<string, unknown>,
  key: string,
): string {
  const value = payload[key];
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new SearchIndexError(
      `payload.${key} is required to enrich the event`,
    );
  }
  return value;
}

/**
 * Source-of-truth enricher: reads the current row from the (read-only)
 * PostgreSQL replica for the resource referenced by the event payload and
 * builds the indexed SearchDocument.
 *
 * Privacy: emails and customer addresses are NOT projected into the index —
 * only fields that never leak PII are searchable.
 *
 * All reads are scoped by tenantId (multi-tenant isolation, golden rule).
 */
@Injectable()
export class PgSourceEnricher implements SearchEnricher {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async enrich(event: SearchIndexedEvent): Promise<SearchDocument> {
    switch (event.type) {
      case 'user.registered':
        return this.enrichUser(event);
      case 'project.created':
        return this.enrichProject(event);
      case 'invoice.created':
      case 'invoice.paid':
      case 'invoice.failed':
        return this.enrichInvoice(event);
      default:
        throw new SearchIndexError(
          `Unsupported event type for enrichment: ${event.type}`,
        );
    }
  }

  private async enrichUser(event: SearchIndexedEvent): Promise<SearchDocument> {
    const resourceId = requiredResourceId(event.payload, 'userId');
    const user = await this.dataSource.getRepository(ReadUserEntity).findOne({
      where: { id: resourceId, tenantId: event.tenantId },
    });
    if (!user) {
      throw this.sourceNotFound(event.type, resourceId, event.tenantId);
    }
    return SearchDocument.create({
      tenantId: event.tenantId,
      resourceType: SEARCH_RESOURCE_TYPES.USER,
      resourceId,
      fields: {
        displayName: user.displayName,
        role: user.role,
      },
      updatedAt: user.createdAt,
    });
  }

  private async enrichProject(event: SearchIndexedEvent): Promise<SearchDocument> {
    const resourceId = requiredResourceId(event.payload, 'projectId');
    const project = await this.dataSource
      .getRepository(ReadProjectEntity)
      .findOne({
        where: { id: resourceId, tenantId: event.tenantId },
      });
    if (!project) {
      throw this.sourceNotFound(event.type, resourceId, event.tenantId);
    }
    return SearchDocument.create({
      tenantId: event.tenantId,
      resourceType: SEARCH_RESOURCE_TYPES.PROJECT,
      resourceId,
      fields: {
        name: project.name,
        slug: project.slug,
        description: project.description,
      },
      updatedAt: project.updatedAt,
    });
  }

  private async enrichInvoice(event: SearchIndexedEvent): Promise<SearchDocument> {
    const resourceId = requiredResourceId(event.payload, 'invoiceId');
    const invoice = await this.dataSource
      .getRepository(ReadInvoiceEntity)
      .findOne({
        where: { id: resourceId, tenantId: event.tenantId },
      });
    if (!invoice) {
      throw this.sourceNotFound(event.type, resourceId, event.tenantId);
    }
    return SearchDocument.create({
      tenantId: event.tenantId,
      resourceType: SEARCH_RESOURCE_TYPES.INVOICE,
      resourceId,
      fields: {
        status: invoice.status,
        amountCents: invoice.amountCents,
        currency: invoice.currency,
        description: invoice.description,
      },
      updatedAt: invoice.updatedAt,
    });
  }

  private sourceNotFound(
    eventType: string,
    resourceId: string,
    tenantId: string,
  ): SearchIndexError {
    return new SearchIndexError(
      `Source row not found for ${eventType}: ${resourceId} (tenant ${tenantId})`,
    );
  }
}