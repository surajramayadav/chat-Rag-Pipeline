package com.ai.Ai.response;

import lombok.AllArgsConstructor;

@AllArgsConstructor
public class Response<T> {

    public boolean success;
    public String message;
    public T data;
    public int statusCode;


}
