-- Links de produtos da Magalu passam a usar a loja de afiliado do Magazine Você
-- (https://www.magazinevoce.com.br/magazinecriabyte/).
--
-- O Magazine Você usa o mesmo caminho do produto da Magalu, só com o prefixo da loja:
--   https://www.magazineluiza.com.br/<slug>/p/<codigo>/<cat>/<sub>/
--   https://www.magazinevoce.com.br/magazinecriabyte/<slug>/p/<codigo>/<cat>/<sub>/
--
-- A url_original continua com o link da Magalu (usada na verificação de preço);
-- a url_afiliada (usada nos botões de compra) recebe o link do Magazine Você.
-- Um gatilho cobre todas as formas de gravar ofertas (extensão, painel, IA, sugestões).

CREATE OR REPLACE FUNCTION criabyte_url_magazine_voce(url TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN url ~* '^https?://((www|m)\.)?magazineluiza\.com\.br/.+'
      THEN regexp_replace(
        url,
        '^https?://((www|m)\.)?magazineluiza\.com\.br/',
        'https://www.magazinevoce.com.br/magazinecriabyte/',
        'i'
      )
    ELSE NULL
  END
$$;

CREATE OR REPLACE FUNCTION criabyte_ofertas_link_magazine_voce()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  convertida TEXT;
BEGIN
  convertida := criabyte_url_magazine_voce(NEW.url_original);
  IF convertida IS NULL THEN
    -- Link afiliado colado como link normal da Magalu também é convertido.
    convertida := criabyte_url_magazine_voce(NEW.url_afiliada);
    IF convertida IS NOT NULL THEN
      NEW.url_afiliada := convertida;
    END IF;
    RETURN NEW;
  END IF;

  -- Mantém um link afiliado escolhido à mão (outra loja/encurtador); troca quando
  -- está vazio, é o link normal da Magalu ou é um link antigo da nossa loja.
  IF NEW.url_afiliada IS NULL
     OR btrim(NEW.url_afiliada) = ''
     OR NEW.url_afiliada ~* '^https?://((www|m)\.)?magazineluiza\.com\.br/'
     OR NEW.url_afiliada ~* '^https?://(www\.)?magazinevoce\.com\.br/magazinecriabyte/' THEN
    NEW.url_afiliada := convertida;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS "ofertas_link_magazine_voce" ON "ofertas";
CREATE TRIGGER "ofertas_link_magazine_voce"
  BEFORE INSERT OR UPDATE OF "url_original", "url_afiliada" ON "ofertas"
  FOR EACH ROW
  EXECUTE FUNCTION criabyte_ofertas_link_magazine_voce();

-- Ofertas da Magalu já cadastradas: dispara o gatilho para preencher o link.
UPDATE "ofertas"
SET "url_afiliada" = "url_afiliada"
WHERE "url_original" ~* '^https?://((www|m)\.)?magazineluiza\.com\.br/'
   OR "url_afiliada" ~* '^https?://((www|m)\.)?magazineluiza\.com\.br/';
