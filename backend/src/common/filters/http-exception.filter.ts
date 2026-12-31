import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';

export interface ErrorResponse {
  statusCode: number;
  error: string;
  message: string | string[];
  timestamp: string;
  path: string;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  constructor() {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const errorResponse = this.buildErrorResponse(exception, request.url);

    // Log error with stack trace for debugging (only in development)
    const isProduction = process.env.NODE_ENV === 'production';
    this.logger.error(
      `${request.method} ${request.url} - ${errorResponse.statusCode} ${errorResponse.error}`,
      isProduction
        ? { message: errorResponse.message }
        : {
            message: errorResponse.message,
            stack: exception instanceof Error ? exception.stack : undefined,
          },
    );

    // In production, don't expose stack traces or internal details
    if (isProduction && errorResponse.statusCode >= 500) {
      response.status(errorResponse.statusCode).json({
        statusCode: errorResponse.statusCode,
        error: errorResponse.error,
        message: 'Internal server error',
        timestamp: errorResponse.timestamp,
        path: errorResponse.path,
      });
    } else {
      response.status(errorResponse.statusCode).json(errorResponse);
    }
  }

  private buildErrorResponse(exception: unknown, path: string): ErrorResponse {
    const timestamp = new Date().toISOString();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const response = exception.getResponse();

      if (typeof response === 'object' && response !== null && 'message' in response) {
        return {
          statusCode: status,
          error: exception.name,
          message: (response as { message: string | string[] }).message,
          timestamp,
          path,
        };
      }

      return {
        statusCode: status,
        error: exception.name,
        message: exception.message,
        timestamp,
        path,
      };
    }

    if (exception instanceof Error) {
      return {
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        error: 'InternalServerErrorException',
        message: 'Internal server error',
        timestamp,
        path,
      };
    }

    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'InternalServerErrorException',
      message: 'Unknown error occurred',
      timestamp,
      path,
    };
  }
}