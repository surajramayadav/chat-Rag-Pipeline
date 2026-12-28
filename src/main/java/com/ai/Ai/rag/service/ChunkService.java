package com.ai.Ai.rag.service;

import lombok.extern.slf4j.Slf4j;
import org.springframework.ai.document.Document;
import org.springframework.ai.transformer.splitter.TokenTextSplitter;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
@Slf4j
public class ChunkService {

    private final TokenTextSplitter tokenTextSplitter;

    public ChunkService(){
        this.tokenTextSplitter=TokenTextSplitter.builder()
                .withChunkSize(800)
                .withChunkOverlap(100)
                .build();
    }

    public List<Document> chunkDocument(List<Document> document){
        return tokenTextSplitter.apply(document);
    }

}
