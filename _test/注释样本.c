#include <stdio.h>

/* this block comment must survive untouched */
// calculate the length of the array
// NOTE: this second line is also English
int main(void)
{
    const char *url = "http://a.b/c";   // string containing slashes must survive
    char mark = '/';
    unsigned int count = 3;  /* single line block, batch must not touch it */
    // print the url and the count
    printf("%s %c %u\n", url, mark, count);
    return 0;
}
