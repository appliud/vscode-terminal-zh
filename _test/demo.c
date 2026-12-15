#include <stdio.h>
#include <stddef.h>

int table_len(const char *table[])
{
    return (int)(sizeof(table) / sizeof(table[0]));
}

int main(void)
{
    const char *names[] = {"a", "b", "c"};
    unsigned int count = 3;
    int loop = -1;
    size_t i = 0;

    for (i = 0; i < sizeof(names) / sizeof(names[0]); i++) {
        printf("%zu %s\n", i, names[i]);
    }
    printf("len %d count %d loop %d\n", table_len(names), count, loop);
    if (count = 0) {
        printf("empty\n");
    }
    return 0;
}
