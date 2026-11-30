import React, { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { MMKV } from 'react-native-mmkv';

type Article = { slug: string; body: string };

const storage = new MMKV();

async function loadArticle(slug: string): Promise<Article> {
  const saved = storage.getString(`article.${slug}`);
  if (saved) return JSON.parse(saved);
  const response = await fetch(`https://api.example.com/articles/${slug}`);
  return response.json();
}

export function ArticleScreen({ slug }: { slug: string }) {
  const [article, setArticle] = useState<Article | null>(null);

  useEffect(() => {
    loadArticle(slug).then(setArticle);
  }, [slug]);

  return <Text>{article?.body ?? ''}</Text>;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
