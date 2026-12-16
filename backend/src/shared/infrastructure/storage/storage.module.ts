import { Global, Module } from '@nestjs/common';
import { ALMACEN_ARCHIVOS, type AlmacenArchivos } from '../../application/ports/almacen-archivos.port.js';
import { SupabaseAlmacenAdapter } from './supabase-almacen.adapter.js';
import { ConfigService } from '@nestjs/config';
import { LocalAlmacenAdapter, elegirAlmacen } from './local-almacen.adapter.js';

@Global()
@Module({
  providers: [
    SupabaseAlmacenAdapter,
    LocalAlmacenAdapter,
    {
      // Supabase Storage; disco local SOLO fuera de producción y con ALMACEN_LOCAL_DIR (desarrollo en mercado_dev).
      provide: ALMACEN_ARCHIVOS,
      useFactory: (c: ConfigService, s: SupabaseAlmacenAdapter, l: LocalAlmacenAdapter) =>
        elegirAlmacen<AlmacenArchivos>(c.get<string>('NODE_ENV'), c.get<string>('ALMACEN_LOCAL_DIR'), s, l),
      inject: [ConfigService, SupabaseAlmacenAdapter, LocalAlmacenAdapter],
    },
  ],
  exports: [ALMACEN_ARCHIVOS],
})
export class StorageModule {}
