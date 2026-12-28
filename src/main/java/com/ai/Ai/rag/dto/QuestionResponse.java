package com.ai.Ai.rag.dto;

import lombok.AllArgsConstructor;

import java.util.List;

@AllArgsConstructor
public class QuestionResponse {
   public String question;
    public String answer;
    public List<String> source;
}
