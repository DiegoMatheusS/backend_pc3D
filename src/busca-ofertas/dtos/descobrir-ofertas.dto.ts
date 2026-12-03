import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Min,
  Max,
  MinLength,
  MaxLength,
  ValidateNested,
} from 'class-validator';

// Anúncio lido pela extensão na busca da loja aberta no Chrome do admin.
// O ProjetoIA ainda confere link, loja e modelo antes de aceitar.
export class CandidatoNavegadorDto {
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(2000)
  url!: string;
  @IsString() @MinLength(2) @MaxLength(500) titulo!: string;
  @IsOptional() @IsNumber() @Min(0.01) @Max(9_999_999) preco?: number | null;
  @IsOptional()
  @IsNumber()
  @Min(0.01)
  @Max(9_999_999)
  precoAnterior?: number | null;
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(2000)
  imagemUrl?: string | null;
}

export class DescobrirOfertasDto {
  @IsIn(['MERCADO_LIVRE', 'MAGALU', 'AMAZON'])
  loja!: 'MERCADO_LIVRE' | 'MAGALU' | 'AMAZON';
  @IsString() @MinLength(2) @MaxLength(300) consulta!: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limite?: number;
  @IsOptional() @IsBoolean() somentePromocoes?: boolean;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(120)
  @ValidateNested({ each: true })
  @Type(() => CandidatoNavegadorDto)
  candidatosNavegador?: CandidatoNavegadorDto[];
}
